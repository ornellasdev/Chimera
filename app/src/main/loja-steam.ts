import type { SobreOJogo } from '../compartilhado/api'

const API = 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/'
const CONQUISTAS = 'https://api.steampowered.com/IPlayerService/GetGameAchievements/v1/'
const IMAGENS = 'https://shared.akamai.steamstatic.com/store_item_assets/'
const ICONES = 'https://shared.akamai.steamstatic.com/community_assets/images/apps'
const ESPERA_MS = 15_000
/** As conquistas só aparecem depois da raridade, então ela não pode demorar. */
const ESPERA_DA_RARIDADE_MS = 5_000
const ESPERA_DA_FILA_MS = 20
const JOGOS_POR_CONSULTA = 50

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
  const nomes = (lista: unknown) =>
    Array.isArray(lista) ? texto(lista.map((e) => e?.name).filter(texto).join(', ')) : null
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
  private fila: Pedido[] = []

  constructor(private readonly buscar: (url: string, opcoes: RequestInit) => Promise<Response>) {}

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
    const dados = await this.pedir(CONQUISTAS, { appid: appId, language: 'brazilian' }, ESPERA_DA_RARIDADE_MS)
    const lista: any[] = dados?.response?.achievements ?? []
    const nomes = lista.map((c) => c.localized_name)
    return new Map(
      lista
        .map((c): [string, number] => [c.localized_name, Number.parseFloat(c.player_percent_unlocked)])
        .filter(([nome, p]) => Number.isFinite(p) && nomes.indexOf(nome) === nomes.lastIndexOf(nome))
    )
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
    const dados = await this.pedir(API, {
      input_json: JSON.stringify({
        ids: appIds.map((id) => ({ appid: Number(id) })),
        context: { language: 'brazilian', country_code: 'BR' },
        data_request: { include_assets: true, include_basic_info: true, include_release: true }
      })
    })
    const itens: any[] = dados?.response?.store_items ?? []
    return new Map(itens.map((item) => [String(item.appid), lerItem(item)]))
  }
}
