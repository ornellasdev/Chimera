import type { AnexosNaTela, ApiDosAnexos, GifAchado, GifNaTela, ImagemNova, ResultadoCom } from '../compartilhado/api'
import type { Resposta } from './conta'

const KLIPY = 'https://api.klipy.com/api/v1'
const ESPERA_MS = 15_000
const GIFS_POR_VEZ = 24
/** Voltar a uma busca recente não gasta outro pedido, que o KLIPY conta por hora. */
const VALIDADE_MS = 10 * 60_000
const BUSCAS_GUARDADAS = 30
const SEM_GIFS = 'O KLIPY, de onde vêm os GIFs, não respondeu. Tente de novo em alguns minutos.'

/** O que o servidor diz junto com o canal dos avisos. Os mais antigos não dizem nada. */
export interface RecursosDoServidor {
  imagens?: boolean
  gifs?: string | null
}

interface Opcoes {
  pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  /** Faz um pedido que não leva nada da conta. */
  buscar(url: string, opcoes?: RequestInit): Promise<Response>
  aoMudar(anexos: AnexosNaTela): void
}

/** Um tamanho de um GIF. O WebP é bem menor que o GIF, e os dois se mexem. */
function lerArquivo(tamanhos: any[]): Omit<GifNaTela, 'id' | 'descricao'> | null {
  for (const tamanho of tamanhos) {
    for (const { url, width, height } of [tamanho?.webp ?? {}, tamanho?.gif ?? {}]) {
      if (typeof url === 'string' && url.startsWith('https://') && width > 0 && height > 0) {
        return { endereco: url, largura: Math.round(width), altura: Math.round(height) }
      }
    }
  }
  return null
}

function lerGif(item: any): GifAchado | null {
  const { hd, md, sm, xs } = item?.file ?? {}
  const inteiro = lerArquivo([md, hd, sm, xs])
  const previa = lerArquivo([sm, xs, md])
  if (item?.type === 'ad' || typeof item?.slug !== 'string' || !inteiro || !previa) return null
  return { id: item.slug, descricao: typeof item.title === 'string' ? item.title : '', ...inteiro, previa }
}

/** O que uma mensagem leva além do texto, no computador e no celular. */
export class Anexos implements ApiDosAnexos {
  private imagens = false
  private chave: string | null = null
  private readonly recentes = new Map<string, { quando: number; achado: ResultadoCom<{ gifs: GifAchado[]; temMais: boolean }> }>()

  constructor(private readonly opcoes: Opcoes) {}

  receber({ imagens, gifs }: RecursosDoServidor): void {
    this.imagens = imagens === true
    this.chave = gifs || null
    this.opcoes.aoMudar(this.naTela())
  }

  naTela(): AnexosNaTela {
    return { imagens: this.imagens, gifs: this.chave !== null }
  }

  async ver(): Promise<AnexosNaTela> {
    return this.naTela()
  }

  async guardarImagem({ imagem, previa }: ImagemNova): Promise<ResultadoCom<{ id: string }>> {
    const resposta = await this.opcoes.pedir<{ id: string }>('POST', '/imagens', { imagem, previa })
    return resposta.ok ? { ok: true, id: resposta.dados.id } : resposta
  }

  /**
   * Sem nada escrito, os GIFs do momento. O KLIPY pede que a busca saia direto do aplicativo, na ordem dele. O pedido
   * não diz quem é a pessoa.
   */
  async buscarGifs(busca: string, pagina: number): Promise<ResultadoCom<{ gifs: GifAchado[]; temMais: boolean }>> {
    if (!this.chave) return { ok: false, erro: 'Este servidor ainda não tem GIFs.' }
    const termo = String(busca).trim().slice(0, 100)
    const parametros = new URLSearchParams({
      ...(termo && { q: termo }),
      page: String(Math.max(1, Math.trunc(Number(pagina)) || 1)),
      per_page: String(GIFS_POR_VEZ),
      locale: 'br',
      content_filter: 'high',
      format_filter: 'webp,gif'
    })
    const chaveDaBusca = parametros.toString()
    const recente = this.recentes.get(chaveDaBusca)
    if (recente && Date.now() - recente.quando < VALIDADE_MS) return recente.achado
    try {
      const endereco = `${KLIPY}/${encodeURIComponent(this.chave)}/gifs/${termo ? 'search' : 'trending'}?${parametros}`
      const resposta = await this.opcoes.buscar(endereco, { signal: AbortSignal.timeout(ESPERA_MS) })
      if (resposta.status === 429) return { ok: false, erro: 'Muita gente está procurando GIFs agora. Tente de novo daqui a pouco.' }
      const corpo: any = await resposta.json()
      if (!resposta.ok || !Array.isArray(corpo?.data?.data)) throw new Error(`Resposta ${resposta.status}`)
      const gifs = (corpo.data.data as unknown[]).map(lerGif).filter((gif) => gif !== null)
      const achado = { ok: true, gifs, temMais: corpo.data.has_next === true } as const
      this.recentes.delete(chaveDaBusca)
      this.recentes.set(chaveDaBusca, { quando: Date.now(), achado })
      if (this.recentes.size > BUSCAS_GUARDADAS) this.recentes.delete(this.recentes.keys().next().value!)
      return achado
    } catch (erro) {
      // O endereço do pedido leva a chave, e por isso não vai para o registro.
      console.error('KLIPY:', erro instanceof Error ? erro.message.replaceAll(this.chave, '…') : 'falhou')
      return { ok: false, erro: SEM_GIFS }
    }
  }
}
