const LOGIN = 'https://steamcommunity.com/openid/login'
const API = 'https://api.steampowered.com'
const OPENID = 'http://specs.openid.net/auth/2.0'
const ESPERA_MS = 15_000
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
    const { playerstats } = await this.#consultar(
      'ISteamUserStats/GetPlayerAchievements/v1/',
      { steamid: steamId, appid: appId },
      400
    )
    if (playerstats?.success === true) {
      const lista: any[] = playerstats.achievements ?? []
      return lista.length > 0 ? { feitas: lista.filter((c) => c.achieved === 1).length, total: lista.length } : null
    }
    // A Steam responde 400 quando o jogo não tem conquistas nem estatísticas.
    if (playerstats?.error === 'Requested app has no stats') return null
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
