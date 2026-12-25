import { lerProgresso, type ProgressoDoComputador } from '../../compartilhado/progresso'
import type { Resposta } from '../conta'
import type { Copia } from './copias'

/** Onde a API do Google fica. Os testes usam outro endereço. */
export const ENDERECO_DO_DRIVE = 'https://www.googleapis.com'
const NOME_DA_PASTA = 'Saves do Kymera'
const TIPO_PASTA = 'application/vnd.google-apps.folder'
const CAMPOS = 'id,createdTime,size,sha256Checksum,appProperties'
const ESPERA_MS = 30_000
const ESPERA_ARQUIVO_MS = 10 * 60_000
/** O Google aceita 124 bytes em cada propriedade, contando o nome dela. */
const LIMITE_DA_PROPRIEDADE = 124
const RENOVAR_ANTES_MS = 60_000

export class ErroDoDrive extends Error {
  constructor(
    mensagem: string,
    /** A pessoa precisa dar a permissão de novo. */
    readonly desligado = false
  ) {
    super(mensagem)
  }
}

interface Opcoes {
  endereco?: string
  buscar(url: string, opcoes?: RequestInit): Promise<Response>
  /** Pede ao servidor do Kymera uma chave nova. */
  renovar(renovacao: string): Promise<Resposta<{ acesso: string; segundos: number }>>
}

interface Arquivo {
  id: string
  createdTime: string
  size?: string
  sha256Checksum?: string
  appProperties?: Record<string, string>
}

/** Corta sem partir uma letra, para o nome caber na propriedade. */
export function caber(nome: string, valor: string): string {
  const bytes = (texto: string) => new TextEncoder().encode(texto).length
  let letras = [...valor]
  while (bytes(nome) + bytes(letras.join('')) > LIMITE_DA_PROPRIEDADE) letras = letras.slice(0, -1)
  return letras.join('')
}

const TIPOS: Copia['tipo'][] = ['automatica', 'manual', 'antes']

function lerCopia({ id, createdTime, appProperties: p = {} }: Arquivo): Copia | null {
  if (!p.jogo || !p.resumo) return null
  return {
    id,
    jogo: p.jogo,
    nome: p.nome ?? p.jogo,
    quando: createdTime,
    computador: p.computador ?? '',
    nomeDoComputador: p.pc ?? '',
    resumo: p.resumo,
    ate: p.ate ?? '',
    tamanho: Number(p.tamanho) || 0,
    arquivos: Number(p.arquivos) || 0,
    tipo: TIPOS.find((t) => t === p.tipo) ?? 'automatica',
    raizes: p.raizes ? p.raizes.split(',') : []
  }
}

function propriedades(copia: Omit<Copia, 'id' | 'quando'>): Record<string, string> {
  const { jogo, nome, computador, nomeDoComputador, resumo, ate, tamanho, arquivos, tipo, raizes } = copia
  const textos = {
    kymera: 'save',
    jogo,
    nome,
    computador,
    pc: nomeDoComputador,
    resumo,
    ate,
    tamanho: String(tamanho),
    arquivos: String(arquivos),
    tipo,
    raizes: raizes.join(',')
  }
  return Object.fromEntries(Object.entries(textos).map(([chave, valor]) => [chave, caber(chave, valor)]))
}

const nomeDoArquivo = ({ nome, nomeDoComputador }: Omit<Copia, 'id' | 'quando'>) =>
  `${nome} - ${new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', 'h')} - ${nomeDoComputador}.zip`

/** O progresso de um computador, como está no Drive. */
export interface ProgressoGuardado {
  id: string
  computador: string
  /** `null` se o arquivo não puder ser lido. */
  progresso: ProgressoDoComputador | null
}

/** Backups no Google Drive da pessoa. O Kymera só enxerga os arquivos que ele mesmo criou. */
export class Drive {
  private acesso: { chave: string; venceEm: number } | null = null

  constructor(
    private readonly opcoes: Opcoes,
    private readonly renovacao: string
  ) {}

  /** Usa a chave que veio junto com a permissão, sem pedir outra. */
  usar(chave: string, segundos: number): void {
    this.acesso = { chave, venceEm: Date.now() + segundos * 1000 - RENOVAR_ANTES_MS }
  }

  async conta(): Promise<{ email: string | null; livre: number | null }> {
    const { user, storageQuota } = await this.json<{
      user?: { emailAddress?: string }
      storageQuota?: { limit?: string; usage?: string }
    }>('/drive/v3/about?fields=user(emailAddress),storageQuota(limit,usage)')
    const livre = storageQuota?.limit ? Math.max(0, Number(storageQuota.limit) - Number(storageQuota.usage)) : null
    return { email: user?.emailAddress ?? null, livre }
  }

  async listar(): Promise<Copia[]> {
    const copias: Copia[] = []
    let pagina = ''
    do {
      const parametros = new URLSearchParams({
        q: "appProperties has { key='kymera' and value='save' } and trashed = false",
        fields: `nextPageToken,files(${CAMPOS})`,
        pageSize: '1000',
        ...(pagina && { pageToken: pagina })
      })
      const recebido = await this.json<{ files: Arquivo[]; nextPageToken?: string }>(`/drive/v3/files?${parametros}`)
      copias.push(...recebido.files.map(lerCopia).filter((c) => c !== null))
      pagina = recebido.nextPageToken ?? ''
    } while (pagina)
    return copias
  }

  /** Envia uma cópia nova. Só termina depois de o Google confirmar que recebeu os mesmos bytes. */
  async enviar(copia: Omit<Copia, 'id' | 'quando'>, conteudo: Uint8Array<ArrayBuffer>, sha256: string): Promise<Copia> {
    const inicio = await this.pedir(`/upload/drive/v3/files?uploadType=resumable&fields=${CAMPOS}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': 'application/zip' },
      body: JSON.stringify({
        name: nomeDoArquivo(copia),
        parents: [await this.pasta()],
        appProperties: propriedades(copia)
      })
    })
    const destino = inicio.headers.get('Location')
    if (!destino) throw new ErroDoDrive('O Google Drive não aceitou o backup.')
    const enviado = await this.pedir(destino, { method: 'PUT', body: conteudo }, ESPERA_ARQUIVO_MS)
    const arquivo = (await enviado.json()) as Arquivo
    if (Number(arquivo.size) !== conteudo.length || (arquivo.sha256Checksum && arquivo.sha256Checksum !== sha256)) {
      await this.apagar(arquivo.id).catch(() => {})
      throw new ErroDoDrive('O backup chegou incompleto ao Google Drive. Tente de novo.')
    }
    const lida = lerCopia(arquivo)
    if (!lida) throw new ErroDoDrive('O Google Drive não aceitou o backup.')
    return lida
  }

  async baixar(id: string): Promise<Uint8Array<ArrayBuffer>> {
    const resposta = await this.pedir(`/drive/v3/files/${encodeURIComponent(id)}?alt=media`, {}, ESPERA_ARQUIVO_MS)
    return new Uint8Array(await resposta.arrayBuffer())
  }

  /** Repete uma cópia antiga como a mais nova, sem baixar nem enviar o conteúdo. */
  async repetir(id: string, copia: Omit<Copia, 'id' | 'quando'>): Promise<Copia> {
    const arquivo = await this.json<Arquivo>(`/drive/v3/files/${encodeURIComponent(id)}/copy?fields=${CAMPOS}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: nomeDoArquivo(copia),
        parents: [await this.pasta()],
        appProperties: propriedades(copia)
      })
    })
    const lida = lerCopia(arquivo)
    if (!lida) throw new ErroDoDrive('O Google Drive não aceitou o backup.')
    return lida
  }

  /** Anota que a cópia já leva em conta tudo o que havia na nuvem até `ate`. */
  async anotar(id: string, ate: string): Promise<void> {
    await this.mudar(id, { appProperties: { ate } })
  }

  /** Vai para a lixeira do Drive, de onde a pessoa ainda pode tirar. */
  async apagar(id: string): Promise<void> {
    await this.mudar(id, { trashed: true })
  }

  /** O progresso que cada computador da pessoa guardou. */
  async lerProgressos(): Promise<ProgressoGuardado[]> {
    const parametros = new URLSearchParams({
      q: "appProperties has { key='kymera' and value='progresso' } and trashed = false",
      fields: 'files(id,appProperties)',
      orderBy: 'createdTime',
      pageSize: '100'
    })
    const { files } = await this.json<{ files: Arquivo[] }>(`/drive/v3/files?${parametros}`)
    return Promise.all(
      files.map(async ({ id, appProperties }) => {
        const texto = new TextDecoder().decode(await this.baixar(id))
        let progresso: ProgressoDoComputador | null = null
        try {
          progresso = lerProgresso(JSON.parse(texto))
        } catch {
          // Um envio pode ter parado no meio. O computador dono do arquivo o grava de novo.
        }
        return { id, computador: appProperties?.computador ?? '', progresso }
      })
    )
  }

  /** Troca o progresso deste computador, que é o único que mexe neste arquivo. */
  async gravarProgresso(id: string | null, progresso: ProgressoDoComputador): Promise<void> {
    const destino =
      id ??
      (
        await this.json<{ id: string }>('/drive/v3/files?fields=id', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Progresso dos jogos.json',
            mimeType: 'application/json',
            parents: [await this.pasta()],
            appProperties: { kymera: 'progresso', computador: progresso.computador }
          })
        })
      ).id
    await this.pedir(`/upload/drive/v3/files/${encodeURIComponent(destino)}?uploadType=media&fields=id`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(progresso)
    })
  }

  private async mudar(id: string, mudanca: object): Promise<void> {
    await this.pedir(`/drive/v3/files/${encodeURIComponent(id)}?fields=id`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mudanca)
    })
  }

  /** Pasta que a pessoa vê no Drive. Ela pode mudar o nome ou mover. */
  private async pasta(): Promise<string> {
    const parametros = new URLSearchParams({
      q: "appProperties has { key='kymera' and value='pasta' } and trashed = false",
      fields: 'files(id)',
      pageSize: '1'
    })
    const { files } = await this.json<{ files: { id: string }[] }>(`/drive/v3/files?${parametros}`)
    if (files[0]) return files[0].id
    const { id } = await this.json<{ id: string }>('/drive/v3/files?fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: NOME_DA_PASTA, mimeType: TIPO_PASTA, appProperties: { kymera: 'pasta' } })
    })
    return id
  }

  private async json<T>(caminho: string, opcoes?: RequestInit): Promise<T> {
    return (await this.pedir(caminho, opcoes)).json() as Promise<T>
  }

  private async pedir(caminho: string, opcoes: RequestInit = {}, espera = ESPERA_MS, repetindo = false): Promise<Response> {
    const url = caminho.startsWith('/') ? (this.opcoes.endereco ?? ENDERECO_DO_DRIVE) + caminho : caminho
    const chave = await this.chave()
    let resposta: Response
    try {
      resposta = await this.opcoes.buscar(url, {
        ...opcoes,
        headers: { ...(opcoes.headers as Record<string, string>), Authorization: `Bearer ${chave}` },
        signal: AbortSignal.timeout(espera)
      })
    } catch {
      throw new ErroDoDrive('O Google Drive não respondeu. Confira a internet e tente de novo.')
    }
    if (resposta.ok) return resposta
    if (resposta.status === 401 && !repetindo) {
      this.acesso = null
      return this.pedir(caminho, opcoes, espera, true)
    }
    const motivo = await resposta.text().catch(() => '')
    console.error('Google Drive:', resposta.status, motivo.slice(0, 300))
    if (motivo.includes('storageQuotaExceeded')) {
      throw new ErroDoDrive('Seu Google Drive está cheio. Libere espaço para guardar os saves.')
    }
    if (resposta.status === 404) throw new ErroDoDrive('Essa cópia não está mais no Google Drive.')
    throw new ErroDoDrive('O Google Drive recusou o pedido. Tente de novo em alguns minutos.')
  }

  private async chave(): Promise<string> {
    if (this.acesso && this.acesso.venceEm > Date.now()) return this.acesso.chave
    const resposta = await this.opcoes.renovar(this.renovacao)
    if (!resposta.ok) throw new ErroDoDrive(resposta.erro, resposta.status === 409)
    this.usar(resposta.dados.acesso, resposta.dados.segundos)
    return resposta.dados.acesso
  }
}
