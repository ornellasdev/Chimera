import { sep } from 'node:path'
import WebTorrent, { type Torrent } from 'webtorrent'
import parseTorrent, { type Instance as TorrentLido } from 'parse-torrent'
import type { ArquivoDoTorrent } from '../../compartilhado/api'

/** O que um arquivo .torrent ou um link magnet descreve. */
export interface TorrentAberto {
  /** Hash que identifica o torrent. */
  id: string
  nome: string
  tamanho: number
  arquivos: ArquivoDoTorrent[]
  /** Arquivo ou pasta que aparece no lugar escolhido. */
  raiz: string
  /** Conteúdo do arquivo .torrent. */
  dados: Uint8Array
}

export interface PedidoDeDownload {
  id: string
  dados: Uint8Array
  pasta: string
  compartilhar: boolean
  /** Só envia. O que mudou no disco não é baixado de novo, para não estragar um jogo em uso. */
  soEnviar: boolean
}

export interface Andamento {
  id: string
  conferindo: boolean
  baixado: number
  velocidade: number
  envio: number
  enviado: number
  pessoas: number
  restante: number | null
}

export type AvisoDoMotor =
  | { tipo: 'andamento'; torrents: Andamento[] }
  | { tipo: 'terminou'; id: string }
  | { tipo: 'falhou'; id: string; codigo: string }

/** Quem baixa. No aplicativo, roda em outro processo. */
export interface Motor {
  abrir(origem: Uint8Array | string): Promise<TorrentAberto>
  desistir(): Promise<void>
  comecar(pedido: PedidoDeDownload): Promise<void>
  mudarCompartilhar(id: string, sim: boolean): Promise<void>
  parar(id: string): Promise<void>
}

interface Opcoes {
  /** Só conversa com quem os endereços do torrent informarem. Usado nos testes. */
  semRedeAberta?: boolean
  aoAvisar: (aviso: AvisoDoMotor) => void
  esperaDoMagnetMs?: number
}

const INTERVALO_MS = 1000
const ESPERA_DO_MAGNET_MS = 90_000
/** Como o `fs-chunk-store`, que tira estes caracteres do nome do arquivo ao gravar. */
const PROIBIDOS = /[<>:"/\\|?*\u0000-\u001f]/g

/** Erros com um código, porque só o código passa de um processo ao outro. */
const erroCom = (codigo: string) => Object.assign(new Error(codigo), { code: codigo })
const codigoDe = (erro: unknown) => {
  const codigo = (erro as { code?: unknown } | null)?.code
  return typeof codigo === 'string' ? codigo : 'DESCONHECIDO'
}

function descrever({ infoHash, name, length, files }: Partial<TorrentLido>, dados: Uint8Array): TorrentAberto {
  if (!infoHash || !name || !length || !files?.length) throw erroCom('TORRENT_INVALIDO')
  // O caminho já vem sem `..`: a biblioteca o resolve a partir de uma raiz.
  const [primeiro = '', ...resto] = files[0]!.path.split(sep)
  const raiz = resto.length > 0 ? primeiro : primeiro.replace(PROIBIDOS, '')
  const unica = files.every((f) => f.path.split(sep)[0] === primeiro)
  if (!raiz || raiz === '.' || raiz === '..' || !unica) throw erroCom('TORRENT_INVALIDO')
  return {
    id: infoHash,
    nome: name,
    tamanho: length,
    arquivos: files.map((f) => ({ nome: f.path, tamanho: f.length })),
    raiz,
    dados
  }
}

/** Baixa e envia torrents com o WebTorrent. */
export class MotorDeTorrents implements Motor {
  private cliente: WebTorrent | null = null
  private relogio: NodeJS.Timeout | null = null
  private readonly torrents = new Map<string, { torrent: Torrent; compartilhar: boolean }>()
  private procurando: { torrent: Torrent; falhar: (erro: Error) => void } | null = null

  constructor(private readonly opcoes: Opcoes) {}

  async abrir(origem: Uint8Array | string): Promise<TorrentAberto> {
    await this.desistir()
    if (typeof origem === 'string') return this.abrirMagnet(origem)
    const lido = await parseTorrent(origem).catch(() => {
      throw erroCom('TORRENT_INVALIDO')
    })
    return descrever(lido as TorrentLido, origem)
  }

  private async abrirMagnet(link: string): Promise<TorrentAberto> {
    const { infoHash } = await Promise.resolve(parseTorrent(link)).catch(() => ({ infoHash: undefined }))
    if (!infoHash) throw erroCom('MAGNET_INVALIDO')
    if (this.torrents.has(infoHash)) throw erroCom('REPETIDO')
    return new Promise<TorrentAberto>((pronto, falhar) => {
      // Sem escolher nenhuma parte, só a lista de arquivos é pedida.
      const torrent = this.pegarCliente().add(link, { deselect: true })
      const terminar = () => {
        clearTimeout(prazo)
        if (this.procurando?.torrent === torrent) this.procurando = null
        torrent.destroy()
      }
      const desistir = (erro: Error) => {
        terminar()
        falhar(erro)
      }
      const prazo = setTimeout(
        () => desistir(erroCom('NINGUEM_RESPONDEU')),
        this.opcoes.esperaDoMagnetMs ?? ESPERA_DO_MAGNET_MS
      )
      this.procurando = { torrent, falhar: desistir }
      torrent.on('error', (erro) => desistir(erro as Error))
      torrent.on('metadata', () => {
        try {
          const aberto = descrever(torrent as unknown as TorrentLido, new Uint8Array(torrent.torrentFile))
          terminar()
          pronto(aberto)
        } catch (erro) {
          desistir(erro as Error)
        }
      })
    })
  }

  async desistir(): Promise<void> {
    this.procurando?.falhar(erroCom('DESISTIU'))
  }

  async comecar({ id, dados, pasta, compartilhar, soEnviar }: PedidoDeDownload): Promise<void> {
    if (this.torrents.has(id)) return
    const torrent = this.pegarCliente().add(dados as Buffer, { path: pasta, deselect: soEnviar, strategy: 'rarest' })
    const item = { torrent, compartilhar }
    this.torrents.set(id, item)
    torrent.on('error', (erro) => {
      if (this.torrents.get(id) !== item) return
      console.error(`O torrent ${id} parou:`, erro)
      this.torrents.delete(id)
      this.opcoes.aoAvisar({ tipo: 'falhou', id, codigo: codigoDe(erro) })
    })
    torrent.on('done', () => {
      if (soEnviar || this.torrents.get(id) !== item) return
      const avisar = () => this.opcoes.aoAvisar({ tipo: 'terminou', id })
      // Os arquivos são fechados antes do aviso, para o jogo já poder ser aberto.
      if (item.compartilhar) avisar()
      else void this.parar(id).then(avisar)
    })
    this.relogio ??= setInterval(() => this.contar(), INTERVALO_MS)
  }

  async mudarCompartilhar(id: string, sim: boolean): Promise<void> {
    const item = this.torrents.get(id)
    if (item) item.compartilhar = sim
  }

  async parar(id: string): Promise<void> {
    const item = this.torrents.get(id)
    if (!item) return
    this.torrents.delete(id)
    if (this.torrents.size === 0 && this.relogio) {
      clearInterval(this.relogio)
      this.relogio = null
    }
    await new Promise<void>((pronto) => item.torrent.destroy({ destroyStore: false }, () => pronto()))
  }

  /** Só para os testes ligarem duas pessoas no mesmo computador. */
  conhecer(id: string, endereco: string): void {
    this.torrents.get(id)?.torrent.addPeer(endereco)
  }

  async fechar(): Promise<void> {
    if (this.relogio) clearInterval(this.relogio)
    const { cliente } = this
    this.cliente = null
    this.torrents.clear()
    if (cliente) await new Promise<void>((pronto) => cliente.destroy(() => pronto()))
  }

  private pegarCliente(): WebTorrent {
    if (this.cliente) return this.cliente
    const rede = !this.opcoes.semRedeAberta
    // Sem UPnP nem NAT-PMP: o Kymera não abre portas no roteador da pessoa.
    const cliente = new WebTorrent({ dht: rede, lsd: false, utp: false, natUpnp: false, natPmp: false })
    cliente.on('error', (erro) => {
      console.error('Os torrents pararam:', erro)
      this.cliente = null
      const ids = [...this.torrents.keys()]
      this.torrents.clear()
      for (const id of ids) this.opcoes.aoAvisar({ tipo: 'falhou', id, codigo: codigoDe(erro) })
    })
    return (this.cliente = cliente)
  }

  private contar(): void {
    this.opcoes.aoAvisar({
      tipo: 'andamento',
      torrents: [...this.torrents].map(([id, { torrent: t }]) => ({
        id,
        conferindo: !t.ready,
        baixado: t.downloaded,
        velocidade: t.downloadSpeed,
        envio: t.uploadSpeed,
        enviado: t.uploaded,
        pessoas: t.numPeers,
        restante: Number.isFinite(t.timeRemaining) ? Math.ceil(t.timeRemaining / 1000) : null
      }))
    })
  }
}
