import type { Idioma } from './idioma.ts'

const LOGIN = 'https://steamcommunity.com/openid/login'
const API = 'https://api.steampowered.com'
const OPENID = 'http://specs.openid.net/auth/2.0'
const ESPERA_MS = 15_000
/** Para nomes e descrições, quando o jogo tem. */
const LINGUAS: Record<Idioma, string> = { pt: 'brazilian', en: 'english' }
/** As mesmas línguas, na numeração da Oficina. */
const LINGUAS_DA_OFICINA: Record<Idioma, string> = { pt: '22', en: '0' }
const CAMPOS_ASSINADOS = ['op_endpoint', 'claimed_id', 'identity', 'return_to', 'response_nonce']

export interface PerfilSteam {
  steamId: string
  nome: string
  avatar: string | null
}

export interface JogoDaConta {
  appId: string
  nome: string
  minutosJogados: number
  ultimaVez: string | null
}

export interface Conquistas {
  feitas: number
  total: number
}

export interface Conquista {
  /** `null` nas conquistas secretas que a pessoa ainda não fez. */
  nome: string | null
  descricao: string | null
  icone: string | null
  feita: boolean
  feitaEm: string | null
}

export interface Icones {
  feita: string | null
  pendente: string | null
  secreta: boolean
}

export interface ModDaOficina {
  id: string
  nome: string
  resumo: string
  imagem: string | null
  inscritos: number
}

export interface ModsDaOficina {
  total: number
  mods: ModDaOficina[]
}

const MODS_POR_PAGINA = 24
/** Números da Steam para a ordem de `QueryFiles`: os mais populares agora e o texto procurado. */
const EM_ALTA = '3'
const PELO_TEXTO = '12'

/** A Steam não respondeu como esperado. A mensagem nunca leva a chave. */
export class ErroSteam extends Error {}

type Buscar = typeof fetch

/** Endereço da Steam em que a pessoa entra e volta para `volta`. */
export function enderecoDeLogin(volta: string): string {
  const parametros = new URLSearchParams({
    'openid.ns': OPENID,
    'openid.mode': 'checkid_setup',
    'openid.return_to': volta,
    'openid.realm': new URL(volta).origin,
    'openid.identity': `${OPENID}/identifier_select`,
    'openid.claimed_id': `${OPENID}/identifier_select`
  })
  return `${LOGIN}?${parametros}`
}

/** Confirma com a Steam a resposta do login. Devolve o SteamID, ou `null` se ela não for válida. */
export async function conferirLogin(
  resposta: URLSearchParams,
  volta: string,
  buscar: Buscar = fetch
): Promise<string | null> {
  // Um campo repetido faria o Kymera ler um valor e a Steam conferir outro.
  const chaves = [...resposta.keys()].filter((chave) => chave.startsWith('openid.'))
  if (new Set(chaves).size !== chaves.length) return null
  const campo = (nome: string) => resposta.get(`openid.${nome}`) ?? ''
  const steamId = /^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/.exec(campo('claimed_id'))?.[1]
  const assinados = campo('signed').split(',')
  if (
    !steamId ||
    campo('ns') !== OPENID ||
    campo('mode') !== 'id_res' ||
    campo('op_endpoint') !== LOGIN ||
    campo('identity') !== campo('claimed_id') ||
    campo('return_to') !== volta ||
    !CAMPOS_ASSINADOS.every((c) => assinados.includes(c))
  ) {
    return null
  }

  const pergunta = new URLSearchParams()
  for (const [chave, valor] of resposta) if (chave.startsWith('openid.')) pergunta.set(chave, valor)
  pergunta.set('openid.mode', 'check_authentication')
  const texto = await pedir(LOGIN, buscar, { method: 'POST', body: pergunta }).then((r) => r.text())
  return texto.split('\n').includes('is_valid:true') ? steamId : null
}

/** `aceito` é um status de erro cuja resposta interessa a quem pediu. */
async function pedir(
  url: string | URL,
  buscar: Buscar,
  opcoes: RequestInit = {},
  aceito?: number
): Promise<Response> {
  let resposta: Response
  try {
    resposta = await buscar(url, { ...opcoes, signal: AbortSignal.timeout(ESPERA_MS) })
  } catch {
    throw new ErroSteam('sem resposta')
  }
  if (!resposta.ok && resposta.status !== aceito) throw new ErroSteam(`resposta ${resposta.status}`)
  return resposta
}

/** Consultas que usam a chave da Steam. */
export class ApiSteam {
  readonly #chave: string
  readonly #buscar: Buscar

  constructor(chave: string, buscar: Buscar = fetch) {
    this.#chave = chave
    this.#buscar = buscar
  }

  async perfil(steamId: string): Promise<PerfilSteam> {
    const { response } = await this.#consultar('ISteamUser/GetPlayerSummaries/v2/', { steamids: steamId })
    const jogador = response?.players?.[0]
    if (typeof jogador?.personaname !== 'string') throw new ErroSteam('perfil ausente')
    return { steamId, nome: jogador.personaname, avatar: jogador.avatarfull ?? null }
  }

  /** Jogos da conta, ou `null` se a pessoa não deixa os detalhes de jogos públicos. */
  async jogos(steamId: string): Promise<JogoDaConta[] | null> {
    const { response } = await this.#consultar('IPlayerService/GetOwnedGames/v1/', {
      steamid: steamId,
      include_appinfo: '1',
      include_played_free_games: '1'
    })
    if (typeof response?.game_count !== 'number') return null
    const jogos: any[] = response.games ?? []
    return jogos
      .filter((j) => Number.isInteger(j.appid) && typeof j.name === 'string')
      .map((j) => ({
        appId: String(j.appid),
        nome: j.name,
        minutosJogados: j.playtime_forever ?? 0,
        ultimaVez: j.rtime_last_played ? new Date(j.rtime_last_played * 1000).toISOString() : null
      }))
  }

  /** Quantas conquistas a pessoa tem no jogo, ou `null` se ele não tiver conquistas. */
  async conquistas(steamId: string, appId: string): Promise<Conquistas | null> {
    const lista = await this.#conquistasDaPessoa(steamId, appId)
    return lista.length > 0 ? { feitas: lista.filter((c) => c.achieved === 1).length, total: lista.length } : null
  }

  /** Cada conquista do jogo, na ordem da Steam, com os ícones de `icones`. */
  async listarConquistas(steamId: string, appId: string, icones: Map<string, Icones>, idioma: Idioma): Promise<Conquista[]> {
    const lista = await this.#conquistasDaPessoa(steamId, appId, idioma)
    return lista.map((c) => {
      const doJogo = icones.get(c.apiname)
      const feita = c.achieved === 1
      const escondida = !feita && doJogo?.secreta === true
      return {
        nome: escondida ? null : c.name || c.apiname,
        descricao: (!escondida && c.description) || null,
        icone: (feita ? doJogo?.feita : doJogo?.pendente) ?? null,
        feita,
        feitaEm: feita && c.unlocktime ? new Date(c.unlocktime * 1000).toISOString() : null
      }
    })
  }

  /** Ícones das conquistas de um jogo, pelo nome interno. São iguais para todas as pessoas. */
  async icones(appId: string): Promise<Map<string, Icones>> {
    const { game } = await this.#consultar('ISteamUserStats/GetSchemaForGame/v2/', { appid: appId, l: LINGUAS.pt })
    const lista: any[] = game?.availableGameStats?.achievements ?? []
    return new Map(
      lista.map((c) => [c.name, { feita: c.icon || null, pendente: c.icongray || null, secreta: c.hidden === 1 }])
    )
  }

  /** Mods prontos para usar na Oficina do jogo. Os que têm conteúdo adulto ficam de fora. */
  async mods(appId: string, busca: string, pagina: number, idioma: Idioma): Promise<ModsDaOficina> {
    const { response } = await this.#consultar('IPublishedFileService/QueryFiles/v1/', {
      appid: appId,
      query_type: busca ? PELO_TEXTO : EM_ALTA,
      search_text: busca,
      page: String(pagina),
      numperpage: String(MODS_POR_PAGINA),
      days: '90',
      // Só itens que o jogo carrega, sem as coleções nem as capturas de tela.
      filetype: '0',
      return_short_description: '1',
      return_previews: '0',
      language: LINGUAS_DA_OFICINA[idioma]
    })
    const lista: any[] = response?.publishedfiledetails ?? []
    return {
      total: response?.total ?? 0,
      mods: lista
        .filter((m) => m.result === 1 && m.title && !m.maybe_inappropriate_sex && !m.maybe_inappropriate_violence)
        .map((m) => ({
          id: String(m.publishedfileid),
          nome: m.title,
          resumo: String(m.short_description ?? '').trim(),
          imagem: String(m.preview_url ?? '').startsWith('https://') ? m.preview_url : null,
          inscritos: Number(m.subscriptions) || 0
        }))
    }
  }

  async #conquistasDaPessoa(steamId: string, appId: string, idioma: Idioma = 'pt'): Promise<any[]> {
    const { playerstats } = await this.#consultar(
      'ISteamUserStats/GetPlayerAchievements/v1/',
      { steamid: steamId, appid: appId, l: LINGUAS[idioma] },
      400
    )
    if (playerstats?.success === true) return playerstats.achievements ?? []
    // A Steam responde 400 quando o jogo não tem conquistas nem estatísticas.
    if (playerstats?.error === 'Requested app has no stats') return []
    throw new ErroSteam('conquistas indisponíveis')
  }

  async #consultar(metodo: string, parametros: Record<string, string>, aceito?: number): Promise<any> {
    if (!this.#chave) throw new ErroSteam('falta STEAM_KEY')
    const url = new URL(metodo, `${API}/`)
    url.search = new URLSearchParams({ ...parametros, key: this.#chave }).toString()
    const resposta = await pedir(url, this.#buscar, {}, aceito)
    try {
      return await resposta.json()
    } catch {
      throw new ErroSteam('resposta ilegível')
    }
  }
}
