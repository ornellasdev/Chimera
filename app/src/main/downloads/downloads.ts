import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { readFile, stat, statfs } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type {
  ApiDosDownloads,
  DownloadNaTela,
  PastaDeJogo,
  PastaDosDownloads,
  Resultado,
  ResultadoCom,
  TorrentNaTela
} from '../../compartilhado/api'
import type { Andamento, AvisoDoMotor, Motor, TorrentAberto } from './motor'

/** Um download da lista. O arquivo .torrent dele fica ao lado, com o nome em `copia`. */
interface Guardado {
  id: string
  nome: string
  raiz: string
  tamanho: number
  pasta: string
  copia: string
  situacao: 'baixando' | 'pausado' | 'concluido'
  compartilhar: boolean
  baixado: number
}

interface Lista {
  /** Última pasta escolhida. */
  pasta: string | null
  downloads: Guardado[]
}

interface Opcoes {
  /** Pasta em que as cópias dos arquivos .torrent ficam. */
  copias: string
  pastaPadrao: string
  criarMotor: (aoAvisar: (aviso: AvisoDoMotor) => void) => Motor
  /** Janelas do sistema. Devolvem `null` se a pessoa desistir. */
  escolherTorrent: () => Promise<string | null>
  escolherPasta: () => Promise<string | null>
  mostrarNaPasta: (caminho: string) => void
  jogarNoLixo: (caminho: string) => Promise<void>
  procurarJogo: (caminho: string) => Promise<PastaDeJogo>
  aoMudar: (downloads: DownloadNaTela[]) => void
  aoTerminar: (nome: string) => void
}

const OK: Resultado = { ok: true }
const falha = (erro: string): { ok: false; erro: string } => ({ ok: false, erro })
const SUMIU = falha('Esse download não está mais na lista.')
const SEM_ARQUIVOS = 'Os arquivos não estão mais na pasta em que foram salvos.'
const MAIOR_TORRENT = 50 * 1024 * 1024

const MENSAGENS: Record<string, string> = {
  TORRENT_INVALIDO: 'O Kymera não conseguiu ler esse torrent. O arquivo pode estar com defeito ou ser de um tipo que ele ainda não abre.',
  MAGNET_INVALIDO: 'Isso não parece um link magnet. Ele começa com "magnet:?xt=urn:btih:".',
  NINGUEM_RESPONDEU: 'Ninguém respondeu com a lista de arquivos. Tente mais tarde ou use o arquivo .torrent.',
  REPETIDO: 'Esse torrent já está nos seus downloads.',
  DESISTIU: 'A procura foi cancelada.',
  ENOSPC: 'O disco ficou sem espaço. Libere espaço e continue o download.',
  EACCES: 'O Kymera não tem permissão para gravar nessa pasta.',
  EPERM: 'O Kymera não tem permissão para gravar nessa pasta.',
  EROFS: 'Essa pasta não aceita gravação.',
  SEM_COPIA: 'O arquivo .torrent guardado pelo Kymera sumiu. Remova o download e adicione de novo.'
}
const explicar = (erro: unknown, padrao: string) => MENSAGENS[(erro as { code?: string } | null)?.code ?? ''] ?? padrao

const SITUACOES: unknown[] = ['baixando', 'pausado', 'concluido']
function ehGuardado(v: unknown): v is Guardado {
  const d = v as Partial<Record<keyof Guardado, unknown>> | null
  return (
    typeof d === 'object' &&
    d !== null &&
    [d.id, d.nome, d.raiz, d.pasta].every((t) => typeof t === 'string' && t !== '') &&
    typeof d.copia === 'string' &&
    /^[\w-]+$/.test(d.copia) &&
    [d.tamanho, d.baixado].every((n) => typeof n === 'number' && Number.isFinite(n)) &&
    SITUACOES.includes(d.situacao) &&
    typeof d.compartilhar === 'boolean'
  )
}

/** Torrents da pessoa: a lista guardada neste computador e o que está em andamento. */
export class Downloads implements ApiDosDownloads {
  private readonly motor: Motor
  private arquivo: string | null = null
  private lista: Lista = { pasta: null, downloads: [] }
  private aberto: TorrentAberto | null = null
  private readonly andamentos = new Map<string, Andamento>()
  private readonly erros = new Map<string, string>()

  constructor(private readonly opcoes: Opcoes) {
    this.motor = opcoes.criarMotor((aviso) => this.ouvir(aviso))
  }

  /** Abre a lista de uma conta, ou para tudo com `null`: ninguém baixa nada sem ver. */
  async usar(arquivo: string | null): Promise<void> {
    if (arquivo === this.arquivo) return
    const antigos = this.lista.downloads
    this.arquivo = arquivo
    this.aberto = null
    this.andamentos.clear()
    this.erros.clear()
    this.lista = arquivo ? this.ler(arquivo) : { pasta: null, downloads: [] }
    this.avisar()
    await Promise.allSettled([this.motor.desistir(), ...antigos.map(({ id }) => this.motor.parar(id))])
    if (this.arquivo !== arquivo) return
    for (const d of this.lista.downloads) {
      if (d.situacao === 'baixando' || (d.situacao === 'concluido' && d.compartilhar)) void this.ligar(d)
    }
  }

  async ver(): Promise<DownloadNaTela[]> {
    return this.naTela()
  }

  async abrirArquivo(): Promise<ResultadoCom<{ torrent: TorrentNaTela | null }>> {
    const caminho = await this.opcoes.escolherTorrent()
    if (!caminho) return { ok: true, torrent: null }
    try {
      if ((await stat(caminho)).size > MAIOR_TORRENT) return falha(MENSAGENS.TORRENT_INVALIDO!)
      return await this.abrir(new Uint8Array(await readFile(caminho)))
    } catch (erro) {
      console.error('Não foi possível ler o torrent:', erro)
      return falha('Não foi possível ler esse arquivo.')
    }
  }

  async abrirMagnet(link: string): Promise<ResultadoCom<{ torrent: TorrentNaTela }>> {
    const limpo = String(link).trim()
    if (!/^magnet:\?/i.test(limpo)) return falha(MENSAGENS.MAGNET_INVALIDO!)
    return this.abrir(limpo)
  }

  async desistir(): Promise<void> {
    this.aberto = null
    await this.motor.desistir()
  }

  async verPasta(): Promise<PastaDosDownloads> {
    const escolhida = this.lista.pasta
    const pasta = escolhida && existsSync(escolhida) ? escolhida : this.opcoes.pastaPadrao
    const livre = await statfs(pasta).then(
      (d) => d.bavail * d.bsize,
      () => null
    )
    return { pasta, livre }
  }

  async escolherPasta(): Promise<PastaDosDownloads | null> {
    const pasta = await this.opcoes.escolherPasta()
    if (!pasta || !this.arquivo) return null
    this.lista.pasta = pasta
    this.gravar()
    return this.verPasta()
  }

  async comecar(id: string, compartilhar: boolean): Promise<Resultado> {
    const { aberto } = this
    if (!aberto || aberto.id !== id || !this.arquivo) return falha('Abra o torrent de novo.')
    const { pasta, livre } = await this.verPasta()
    if (livre !== null && livre < aberto.tamanho) return falha('Não há espaço livre nessa pasta para o download.')
    const destino = join(pasta, aberto.raiz)
    // Sem esta conferência, um torrent poderia trocar arquivos que a pessoa já tem.
    if (existsSync(destino) || this.lista.downloads.some((d) => join(d.pasta, d.raiz) === destino)) {
      return falha(`Já existe "${aberto.raiz}" nessa pasta. Escolha outra.`)
    }
    if (this.buscar(id)) return falha(MENSAGENS.REPETIDO!)
    const { nome, raiz, tamanho, dados } = aberto
    const novo: Guardado = {
      id,
      nome,
      raiz,
      tamanho,
      pasta,
      copia: randomUUID(),
      situacao: 'baixando',
      compartilhar: compartilhar === true,
      baixado: 0
    }
    try {
      mkdirSync(this.opcoes.copias, { recursive: true })
      writeFileSync(this.copiaDe(novo), dados)
    } catch (erro) {
      console.error('Não foi possível guardar o torrent:', erro)
      return falha('Não foi possível salvar o download neste computador.')
    }
    this.aberto = null
    this.lista.downloads = [novo, ...this.lista.downloads]
    this.mudou()
    await this.ligar(novo)
    return OK
  }

  async pausar(id: string): Promise<Resultado> {
    const d = this.buscar(id)
    if (!d) return SUMIU
    if (d.situacao !== 'baixando') return OK
    d.situacao = 'pausado'
    d.baixado = this.andamentos.get(id)?.baixado ?? d.baixado
    this.erros.delete(id)
    await this.desligar(id)
    return OK
  }

  async continuar(id: string): Promise<Resultado> {
    const d = this.buscar(id)
    if (!d) return SUMIU
    if (d.situacao === 'concluido') return OK
    d.situacao = 'baixando'
    this.mudou()
    await this.ligar(d)
    return OK
  }

  async compartilhar(id: string, sim: boolean): Promise<Resultado> {
    const d = this.buscar(id)
    if (!d) return SUMIU
    const liga = sim === true
    if (d.situacao !== 'concluido') {
      d.compartilhar = liga
      this.mudou()
      await this.motor.mudarCompartilhar(id, liga)
      return OK
    }
    if (liga && !existsSync(join(d.pasta, d.raiz))) return falha(SEM_ARQUIVOS)
    d.compartilhar = liga
    this.erros.delete(id)
    this.mudou()
    if (liga) await this.ligar(d)
    else await this.desligar(id)
    return OK
  }

  async remover(id: string, apagar: boolean): Promise<Resultado> {
    const d = this.buscar(id)
    if (!d) return SUMIU
    await this.desligar(id)
    const caminho = join(d.pasta, d.raiz)
    if (apagar === true && existsSync(caminho)) {
      try {
        await this.opcoes.jogarNoLixo(caminho)
      } catch (erro) {
        console.error('Não foi possível apagar o download:', erro)
        if (d.situacao === 'baixando') d.situacao = 'pausado'
        this.mudou()
        return falha('Não foi possível mandar os arquivos para a lixeira. Feche o que estiver usando a pasta e tente de novo.')
      }
    }
    rmSync(this.copiaDe(d), { force: true })
    this.lista.downloads = this.lista.downloads.filter((outro) => outro !== d)
    this.erros.delete(id)
    this.mudou()
    return OK
  }

  async abrirPasta(id: string): Promise<Resultado> {
    const d = this.buscar(id)
    if (!d) return SUMIU
    const caminho = join(d.pasta, d.raiz)
    if (!existsSync(caminho)) return falha(d.situacao === 'concluido' ? SEM_ARQUIVOS : 'O download ainda não criou nenhum arquivo.')
    this.opcoes.mostrarNaPasta(caminho)
    return OK
  }

  async procurarJogo(id: string): Promise<ResultadoCom<{ achado: PastaDeJogo }>> {
    const d = this.buscar(id)
    if (!d) return falha('Esse download não está mais na lista.')
    if (d.situacao !== 'concluido') return falha('Espere o download terminar.')
    const caminho = join(d.pasta, d.raiz)
    if (!existsSync(caminho)) return falha(SEM_ARQUIVOS)
    return { ok: true, achado: await this.opcoes.procurarJogo(caminho) }
  }

  private async abrir(origem: Uint8Array | string): Promise<ResultadoCom<{ torrent: TorrentNaTela }>> {
    this.aberto = null
    const { arquivo } = this
    try {
      const aberto = await this.motor.abrir(origem)
      if (this.arquivo !== arquivo) return falha(MENSAGENS.DESISTIU!)
      if (this.buscar(aberto.id)) return falha(MENSAGENS.REPETIDO!)
      this.aberto = aberto
      const { id, nome, tamanho, arquivos } = aberto
      return { ok: true, torrent: { id, nome, tamanho, arquivos } }
    } catch (erro) {
      return falha(explicar(erro, 'Não foi possível abrir esse torrent.'))
    }
  }

  private async ligar(d: Guardado): Promise<void> {
    this.erros.delete(d.id)
    try {
      const dados = await readFile(this.copiaDe(d)).catch(() => {
        throw Object.assign(new Error('Sem a cópia do torrent'), { code: 'SEM_COPIA' })
      })
      const soEnviar = d.situacao === 'concluido'
      if (soEnviar && !existsSync(join(d.pasta, d.raiz))) {
        d.compartilhar = false
        return this.mudou()
      }
      // A pessoa pode ter pausado, removido ou saído da conta enquanto o arquivo era lido.
      if (!this.lista.downloads.includes(d) || d.situacao === 'pausado') return
      const { id, pasta, compartilhar } = d
      await this.motor.comecar({ id, dados: new Uint8Array(dados), pasta, compartilhar, soEnviar })
    } catch (erro) {
      console.error('Não foi possível começar o download:', erro)
      this.falhou(d.id, erro)
    }
    this.avisar()
  }

  private async desligar(id: string): Promise<void> {
    this.andamentos.delete(id)
    this.mudou()
    await this.motor.parar(id).catch((erro) => console.error('O download não parou direito:', erro))
    this.andamentos.delete(id)
  }

  private ouvir(aviso: AvisoDoMotor): void {
    if (aviso.tipo === 'falhou') {
      this.falhou(aviso.id, { code: aviso.codigo })
      return this.avisar()
    }
    if (aviso.tipo === 'andamento') {
      for (const a of aviso.torrents) {
        const d = this.buscar(a.id)
        // O aviso pode ter saído antes de a pessoa pausar.
        if (!d || d.situacao === 'pausado' || (d.situacao === 'concluido' && !d.compartilhar)) continue
        this.andamentos.set(a.id, a)
      }
      return this.avisar()
    }
    const d = this.buscar(aviso.id)
    if (!d || d.situacao !== 'baixando') return
    d.situacao = 'concluido'
    d.baixado = d.tamanho
    if (!d.compartilhar) void this.desligar(d.id)
    this.mudou()
    this.opcoes.aoTerminar(d.nome)
  }

  private falhou(id: string, erro: unknown): void {
    const d = this.buscar(id)
    if (!d) return
    d.baixado = this.andamentos.get(id)?.baixado ?? d.baixado
    this.andamentos.delete(id)
    this.erros.set(id, explicar(erro, 'O download parou. Tente continuar.'))
  }

  private buscar(id: string): Guardado | undefined {
    return this.lista.downloads.find((d) => d.id === id)
  }

  private copiaDe({ copia }: Guardado): string {
    return join(this.opcoes.copias, `${copia}.torrent`)
  }

  private naTela(): DownloadNaTela[] {
    return this.lista.downloads.map((d) => {
      const a = this.andamentos.get(d.id)
      const erro = this.erros.get(d.id) ?? null
      const estado = (): DownloadNaTela['estado'] => {
        if (d.situacao === 'concluido') return d.compartilhar && !erro ? 'compartilhando' : 'concluido'
        if (erro) return 'erro'
        if (d.situacao === 'pausado') return 'pausado'
        return !a || a.conferindo ? 'conferindo' : 'baixando'
      }
      return {
        id: d.id,
        nome: d.nome,
        estado: estado(),
        erro,
        tamanho: d.tamanho,
        baixado: d.situacao === 'concluido' ? d.tamanho : a && !a.conferindo ? Math.min(a.baixado, d.tamanho) : d.baixado,
        velocidade: a?.velocidade ?? 0,
        envio: a?.envio ?? 0,
        enviado: a?.enviado ?? 0,
        pessoas: a?.pessoas ?? 0,
        restante: a?.restante ?? null,
        pasta: d.pasta,
        compartilhar: d.compartilhar
      }
    })
  }

  private avisar(): void {
    this.opcoes.aoMudar(this.naTela())
  }

  private mudou(): void {
    this.gravar()
    this.avisar()
  }

  private ler(arquivo: string): Lista {
    if (!existsSync(arquivo)) return { pasta: null, downloads: [] }
    try {
      const { pasta, downloads } = JSON.parse(readFileSync(arquivo, 'utf8')) as Record<string, unknown>
      if (!Array.isArray(downloads) || !downloads.every(ehGuardado)) throw new Error('formato inesperado')
      return { pasta: typeof pasta === 'string' ? pasta : null, downloads }
    } catch (erro) {
      const copia = `${arquivo}.com-erro-${Date.now()}`
      console.error(`Lista de downloads ilegível, guardada em ${copia}:`, erro)
      renameSync(arquivo, copia)
      return { pasta: null, downloads: [] }
    }
  }

  /** Grava em um arquivo temporário e troca, para uma queda não corromper a lista. */
  private gravar(): void {
    if (!this.arquivo) return
    try {
      mkdirSync(dirname(this.arquivo), { recursive: true })
      const temporario = `${this.arquivo}.tmp`
      writeFileSync(temporario, JSON.stringify({ versao: 1, ...this.lista }, null, 2))
      renameSync(temporario, this.arquivo)
    } catch (erro) {
      console.error('Não foi possível gravar a lista de downloads:', erro)
    }
  }
}
