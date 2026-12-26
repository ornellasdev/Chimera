import type {
  AnaliseNaTela,
  EdicaoNaTela,
  FiltroDasAnalises,
  ConquistaPublicada,
  JogoDaLoja,
  PaginaNaTela,
  PrecoNaTela,
  SobreOJogo
} from '../compartilhado/api'
import { idioma, type Idioma } from '../compartilhado/idioma'

const API = 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/'
const CONQUISTAS = 'https://api.steampowered.com/IPlayerService/GetGameAchievements/v1/'
const BUSCA = 'https://api.steampowered.com/IStoreQueryService/SearchSuggestions/v1/'
const ANALISES = 'https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/'
const GENEROS = 'https://api.steampowered.com/IStoreService/GetTagList/v1/'
const VIDEOS = 'https://video.akamai.steamstatic.com/store_trailers/'
const IMAGENS = 'https://shared.akamai.steamstatic.com/store_item_assets/'
const ICONES = 'https://shared.akamai.steamstatic.com/community_assets/images/apps'
const ESPERA_MS = 15_000
/** As conquistas só aparecem depois da raridade, então ela não pode demorar. */
const ESPERA_DA_RARIDADE_MS = 5_000
const ESPERA_DA_FILA_MS = 20
const JOGOS_POR_CONSULTA = 50
const RESULTADOS_DA_BUSCA = 12
const GENEROS_NA_PAGINA = 6
const ANALISES_POR_VEZ = 20
/** Os preços mudam poucas vezes por dia. */
const VALIDADE_DA_PAGINA_MS = 10 * 60_000
/** Marca da Steam para jogos de sexo explícito, que ficam fora da busca. */
const SO_ADULTOS = 3
const lingua = (qual = idioma()) => (qual === 'en' ? 'english' : 'brazilian')
/** Em inglês, a pessoa continua no Brasil, e os preços em reais. */
const contexto = (qual?: Idioma) => ({ language: lingua(qual), country_code: 'BR' })

export interface ConquistaNaLoja extends ConquistaPublicada {
  /** Nome interno, igual em todos os idiomas. */
  id: string
  secreta: boolean
}

export interface ItemDaLoja {
  capa: string | null
  arte: string | null
  sobre: SobreOJogo | null
}

const VAZIO: ItemDaLoja = { capa: null, arte: null, sobre: null }

const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

function lerItem(item: any): ItemDaLoja {
  if (item?.success !== 1) return VAZIO
  const formato = texto(item.assets?.asset_url_format)
  const imagem = (arquivo: unknown) =>
    formato && typeof arquivo === 'string' ? IMAGENS + formato.replace('${FILENAME}', arquivo) : null
  const nomes = (empresas: unknown) => texto(lista(empresas).map((e) => e?.name).filter(texto).join(', '))
  const lancamento = item.release?.steam_release_date
  const descricao = texto(item.basic_info?.short_description)
  return {
    capa: imagem(item.assets?.library_capsule),
    arte: imagem(item.assets?.library_hero),
    sobre: descricao
      ? {
          descricao,
          desenvolvedora: nomes(item.basic_info.developers),
          publicadora: nomes(item.basic_info.publishers),
          lancadoEm:
            Number.isSafeInteger(lancamento) && lancamento > 0
              ? new Date(lancamento * 1000).toISOString()
              : null
        }
      : null
  }
}

const lista = (v: unknown): any[] => (Array.isArray(v) ? v : [])

/** Os preços já vêm em reais, porque a consulta diz que a pessoa está no Brasil. */
function lerPreco(opcao: any): PrecoNaTela | null {
  const centavos = Number(opcao?.final_price_in_cents)
  if (!Number.isSafeInteger(centavos) || centavos <= 0) return null
  return {
    centavos,
    cheio: Number(opcao.original_price_in_cents) || centavos,
    desconto: Number(opcao.discount_pct) || 0
  }
}

function lerEdicao(opcao: any): EdicaoNaTela | null {
  const preco = lerPreco(opcao)
  const nome = texto(opcao?.purchase_option_name)
  const fim = opcao?.active_discounts?.[0]?.discount_end_date
  if (!preco || !nome) return null
  return { nome, preco, ate: Number.isSafeInteger(fim) && fim > 0 ? new Date(fim * 1000).toISOString() : null }
}

function lerPagina(item: any, generos: Map<number, string>): PaginaNaTela | null {
  const nome = texto(item?.name)
  if (item?.success !== 1 || !nome) return null
  const { capa, arte, sobre } = lerItem(item)
  const captura = (c: any) => {
    const arquivo = texto(c?.filename)
    if (!arquivo) return []
    const inteira = IMAGENS + arquivo
    return [{ ordem: Number(c.ordinal) || 0, miniatura: inteira.replace(/\.jpg/, '.600x338.jpg'), inteira }]
  }
  const resumo = item.reviews?.summary_filtered
  const comum = item.best_purchase_option?.packageid
  const edicoes = lista(item.purchase_options)
    .filter((o) => o.packageid === comum || o.is_edition)
    // A comum vem primeiro, ainda que uma edição maior esteja mais barata.
    .sort((a, b) => Number(b.packageid === comum) - Number(a.packageid === comum))
  return {
    appId: String(item.appid),
    nome,
    capa,
    arte,
    sobre,
    generos: lista(item.tagids).map((id) => generos.get(id)).filter((g) => g !== undefined).slice(0, GENEROS_NA_PAGINA),
    gratis: item.is_free === true,
    edicoes: edicoes.map(lerEdicao).filter((e) => e !== null),
    notaDaSteam: resumo?.review_count > 0 ? { total: resumo.review_count, positivas: resumo.percent_positive } : null,
    // As que a Steam marca para adultos ficam de fora: perguntar a idade não basta para mostrá-las.
    capturas: lista(item.screenshots?.all_ages_screenshots)
      .flatMap(captura)
      .sort((a, b) => a.ordem - b.ordem)
      .map(({ ordem: _, ...c }) => c),
    trailers: [...lista(item.trailers?.highlights), ...lista(item.trailers?.other_trailers)].flatMap((t) => {
      const hls = lista(t.adaptive_trailers).find((a) => a.encoding === 'hls_h264')
      const formato = texto(t.trailer_url_format)
      const imagem = t.screenshot_full ?? t.screenshot_medium
      if (!texto(hls?.cdn_path)) return []
      return [{
        nome: texto(t.trailer_name) ?? 'Trailer',
        imagem: formato && texto(imagem) ? IMAGENS + formato.replace('${FILENAME}', imagem) : null,
        video: VIDEOS + hls.cdn_path
      }]
    })
  }
}

/** O texto vem com marcas como `[b]`, que aqui apareceriam escritas. */
function lerAnalise(a: any): AnaliseNaTela | null {
  const original = String(a?.review ?? '')
  const limpo = original.replace(/\[\/?[a-z][a-z0-9]*(=[^\]]*)?\]/gi, '').trim()
  if (!limpo) return null
  return {
    id: String(a.recommendationid),
    // A Steam só dá o número da conta de quem escreveu, que não diz nada a quem lê.
    autor: null,
    minha: false,
    recomenda: a.voted_up === true,
    texto: limpo,
    spoiler: /\[spoiler\]/i.test(original),
    segundos: a.author?.playtime_at_review > 0 ? a.author.playtime_at_review * 60 : null,
    em: new Date((Number(a.timestamp_created) || 0) * 1000).toISOString(),
    uteis: Math.max(0, Number(a.votes_up) || 0),
    util: false
  }
}

/**
 * Endereço atual do ícone de uma conquista. A Steam ainda informa o antigo, onde faltam os dos jogos
 * novos, como GOALS.
 */
export function enderecoDoIcone(appId: string, icone: string): string {
  return `${ICONES}/${appId}/${icone.split('/').pop()}`
}

interface Pedido {
  appId: string
  resolver: (item: ItemDaLoja) => void
  rejeitar: (erro: unknown) => void
}

/** Dados públicos da loja da Steam, que não pedem chave nem conta. */
export class LojaSteam {
  private readonly itens = new Map<string, Promise<ItemDaLoja>>()
  private readonly paginas = new Map<string, { quando: number; pagina: Promise<PaginaNaTela | null> }>()
  private generos: Promise<Map<number, string>> | null = null
  private fila: Pedido[] = []

  constructor(private readonly buscar: (url: string, opcoes: RequestInit) => Promise<Response>) {}

  /** O que está guardado veio no idioma anterior. */
  esquecer(): void {
    this.itens.clear()
    this.paginas.clear()
    this.generos = null
  }

  /** O que a loja sabe do jogo. Falha se a Steam não responder. */
  item(appId: string): Promise<ItemDaLoja> {
    let item = this.itens.get(appId)
    if (!item) {
      item = new Promise<ItemDaLoja>((resolver, rejeitar) => {
        // Uma tela pede muitas capas de uma vez, então elas vão juntas em uma consulta.
        if (this.fila.length === 0) setTimeout(() => this.consultarFila(), ESPERA_DA_FILA_MS)
        this.fila.push({ appId, resolver, rejeitar })
      })
      this.itens.set(appId, item)
      // Uma falha não fica guardada, para a próxima consulta tentar de novo.
      item.catch(() => this.itens.delete(appId))
    }
    return item
  }

  /**
   * Porcentagem de jogadores que têm cada conquista, pelo nome em português. Nomes repetidos no mesmo
   * jogo ficam de fora, porque não dá para saber de qual conquista se trata.
   */
  async raridades(appId: string): Promise<Map<string, number>> {
    const conquistas = await this.pedirConquistas(appId, ESPERA_DA_RARIDADE_MS)
    const nomes = conquistas.map((c) => c.localized_name)
    return new Map(
      conquistas
        .map((c): [string, number] => [c.localized_name, Number.parseFloat(c.player_percent_unlocked)])
        .filter(([nome, p]) => Number.isFinite(p) && nomes.indexOf(nome) === nomes.lastIndexOf(nome))
    )
  }

  /** As conquistas que o jogo tem hoje na Steam. Nada fica guardado, para uma nova aparecer logo. */
  async conquistas(appId: string): Promise<ConquistaNaLoja[]> {
    return (await this.pedirConquistas(appId))
      .filter((c) => texto(c?.localized_name) && !c.archived)
      .map((c) => {
        const raridade = Number.parseFloat(c.player_percent_unlocked)
        return {
          id: String(c.internal_name),
          nome: c.localized_name.trim(),
          descricao: texto(c.localized_desc),
          icone: texto(c.icon) && enderecoDoIcone(appId, c.icon),
          raridade: Number.isFinite(raridade) ? raridade : null,
          secreta: c.hidden === true
        }
      })
  }

  /** Tudo o que a página do jogo mostra, ou `null` se a loja não tiver o jogo. */
  pagina(appId: string): Promise<PaginaNaTela | null> {
    const guardada = this.paginas.get(appId)
    if (guardada && Date.now() - guardada.quando < VALIDADE_DA_PAGINA_MS) return guardada.pagina
    const pagina = this.pedirPagina(appId)
    this.paginas.set(appId, { quando: Date.now(), pagina })
    pagina.catch(() => this.paginas.delete(appId))
    return pagina
  }

  /** Os nomes vêm no idioma pedido: `The Plucky Squire`, em português, é `O Escudeiro Valente`. */
  async procurar(busca: string, qual?: Idioma): Promise<JogoDaLoja[]> {
    const dados = await this.comJson(BUSCA, {
      search_term: busca,
      max_results: RESULTADOS_DA_BUSCA,
      context: contexto(qual),
      data_request: { include_assets: true },
      filters: { type_filters: { include_games: true } }
    })
    return lista(dados?.response?.store_items)
      .filter((i) => i?.success === 1 && texto(i.name) && !lista(i.content_descriptorids).includes(SO_ADULTOS))
      .map((i) => ({
        appId: String(i.appid),
        nome: i.name.trim(),
        capa: lerItem(i).capa,
        preco: lerPreco(i.best_purchase_option),
        gratis: i.is_free === true
      }))
  }

  /** Nome e preço de agora de vários jogos. */
  async precos(appIds: string[]): Promise<Map<string, Pick<JogoDaLoja, 'nome' | 'preco' | 'gratis'>>> {
    if (appIds.length === 0) return new Map()
    const dados = await this.comJson(API, {
      ids: appIds.map((id) => ({ appid: Number(id) })),
      context: contexto(),
      data_request: { include_basic_info: true }
    })
    return new Map(
      lista(dados?.response?.store_items)
        .filter((i) => i?.success === 1 && texto(i.name))
        .map((i) => [String(i.appid), { nome: i.name, preco: lerPreco(i.best_purchase_option), gratis: i.is_free === true }])
    )
  }

  /** Análises em português, com o endereço das próximas. */
  async analises(
    appId: string,
    { ordem, recomenda }: FiltroDasAnalises,
    proxima?: string
  ): Promise<{ analises: AnaliseNaTela[]; proxima: string | null }> {
    const dados = await this.comJson(ANALISES, {
      appid: Number(appId),
      languages: idioma() === 'en' ? ['english'] : ['brazilian', 'portuguese'],
      // Os números são os da Steam. As mais úteis valem para o último ano.
      filter: ordem === 'uteis' ? 0 : 1,
      day_range: 365,
      review_type: recomenda === null ? 0 : recomenda ? 1 : 2,
      num_per_page: ANALISES_POR_VEZ,
      cursor: proxima ?? '*'
    })
    const { reviews, cursor } = dados?.response ?? {}
    const vieram = lista(reviews)
    return {
      analises: vieram.map(lerAnalise).filter((a) => a !== null),
      proxima: vieram.length === ANALISES_POR_VEZ && texto(cursor) && cursor !== proxima ? cursor : null
    }
  }

  private async pedirPagina(appId: string): Promise<PaginaNaTela | null> {
    const [dados, generos] = await Promise.all([
      this.comJson(API, {
        ids: [{ appid: Number(appId) }],
        context: contexto(),
        data_request: {
          include_assets: true,
          include_basic_info: true,
          include_release: true,
          include_all_purchase_options: true,
          include_screenshots: true,
          include_trailers: true,
          include_reviews: true,
          include_tag_count: GENEROS_NA_PAGINA
        }
      }),
      // Sem os nomes dos gêneros, o resto da página continua servindo.
      this.nomesDosGeneros().catch(() => new Map<number, string>())
    ])
    return lerPagina(dados?.response?.store_items?.[0], generos)
  }

  private async pedirConquistas(appId: string, espera?: number): Promise<any[]> {
    const dados = await this.pedir(CONQUISTAS, { appid: appId, language: lingua() }, espera)
    return lista(dados?.response?.achievements)
  }

  private nomesDosGeneros(): Promise<Map<number, string>> {
    if (!this.generos) {
      this.generos = this.pedir(GENEROS, { language: lingua() }).then(
        (dados) => new Map(lista(dados?.response?.tags).map((t) => [t.tagid, t.name]))
      )
      this.generos.catch(() => (this.generos = null))
    }
    return this.generos
  }

  private comJson(endereco: string, pedido: unknown): Promise<any> {
    return this.pedir(endereco, { input_json: JSON.stringify(pedido) })
  }

  private async pedir(
    endereco: string,
    parametros: Record<string, string>,
    espera = ESPERA_MS
  ): Promise<any> {
    const url = `${endereco}?${new URLSearchParams(parametros)}`
    const resposta = await this.buscar(url, { signal: AbortSignal.timeout(espera) })
    if (!resposta.ok) throw new Error(`Loja da Steam: resposta ${resposta.status}`)
    return resposta.json()
  }

  private consultarFila(): void {
    const fila = this.fila
    this.fila = []
    for (let i = 0; i < fila.length; i += JOGOS_POR_CONSULTA) {
      const parte = fila.slice(i, i + JOGOS_POR_CONSULTA)
      this.consultar(parte.map((p) => p.appId)).then(
        (itens) => parte.forEach((p) => p.resolver(itens.get(p.appId) ?? VAZIO)),
        (erro) => parte.forEach((p) => p.rejeitar(erro))
      )
    }
  }

  private async consultar(appIds: string[]): Promise<Map<string, ItemDaLoja>> {
    const dados = await this.comJson(API, {
      ids: appIds.map((id) => ({ appid: Number(id) })),
      context: contexto(),
      data_request: { include_assets: true, include_basic_info: true, include_release: true }
    })
    const itens: any[] = dados?.response?.store_items ?? []
    return new Map(itens.map((item) => [String(item.appid), lerItem(item)]))
  }
}
