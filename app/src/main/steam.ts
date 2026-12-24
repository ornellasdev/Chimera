import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import type { JogoDaConta } from './conta'
import { blocoVdf, lerVdf, textoVdf, type Vdf } from './vdf'

export interface JogoSteam {
  appId: string
  nome: string
  segundosJogados: number
  ultimaVez: string | null
  /** Arquivo da capa neste computador. */
  capa: string | null
  /** Arquivo da arte larga neste computador. */
  arte: string | null
  /** Pasta em que o jogo está instalado. */
  pasta: string | null
  /** Onde o Proton guarda o Windows simulado do jogo, exista ela ou não. */
  prefixo: string | null
}

export interface JogoSteamNaLista extends JogoSteam {
  instalado: boolean
}

/** Itens que a Steam instala junto com os jogos, mas que não são jogos. */
const FERRAMENTAS = /^(proton\b|steam linux runtime|steamworks common redistributables)/i
const INSTALADO = 4
const CAPAS = ['library_600x900.jpg', 'library_capsule.jpg']
const ARTES = ['library_hero.jpg']

function lerArquivoVdf(arquivo: string): Vdf | undefined {
  try {
    return lerVdf(readFileSync(arquivo, 'utf8'))
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error(`Não foi possível ler ${arquivo}:`, erro)
    }
    return undefined
  }
}

function pastaNoRegistro(): string | undefined {
  try {
    const saida = execFileSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], {
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore']
    })
    return /SteamPath\s+REG_SZ\s+(.+)/.exec(saida)?.[1]?.trim()
  } catch {
    return undefined
  }
}

/** Pasta de instalação da Steam, ou `null` se ela não estiver neste computador. */
export function encontrarSteam(): string | null {
  const casa = homedir()
  const candidatas = process.env.KYMERA_PASTA_STEAM
    ? [process.env.KYMERA_PASTA_STEAM]
    : process.platform === 'win32'
      ? [pastaNoRegistro(), 'C:\\Program Files (x86)\\Steam']
      : [
          join(casa, '.local/share/Steam'),
          join(casa, '.steam/steam'),
          join(casa, '.var/app/com.valvesoftware.Steam/.local/share/Steam'),
          join(casa, 'snap/steam/common/.local/share/Steam')
        ]
  return candidatas.find((p): p is string => !!p && existsSync(join(p, 'steamapps'))) ?? null
}

function pastasDeJogos(raiz: string): string[] {
  const lista = blocoVdf(lerArquivoVdf(join(raiz, 'steamapps/libraryfolders.vdf')), 'libraryfolders')
  const outras = Object.values(lista ?? {}).map((v) =>
    typeof v === 'string' ? v : textoVdf(v, 'path')
  )
  const reais = new Set<string>()
  for (const pasta of [raiz, ...outras]) {
    if (!pasta) continue
    const steamapps = join(pasta, 'steamapps')
    // Um disco externo pode estar desconectado.
    if (existsSync(steamapps)) reais.add(realpathSync(steamapps))
  }
  return [...reais]
}

/** SteamID de quem usou a Steam por último neste computador. */
export function ultimaConta(raiz: string): string | undefined {
  const contas = blocoVdf(lerArquivoVdf(join(raiz, 'config/loginusers.vdf')), 'users') ?? {}
  return Object.entries(contas).find(
    ([, conta]) => typeof conta === 'object' && textoVdf(conta, 'MostRecent') === '1'
  )?.[0]
}

/** Horas e datas que a própria Steam guarda no computador, por conta. */
function usoDaConta(raiz: string, steamId = ultimaConta(raiz)): Vdf | undefined {
  if (!steamId || !/^\d+$/.test(steamId)) return undefined
  const conta = String(BigInt(steamId) & 0xffffffffn)
  const config = lerArquivoVdf(join(raiz, 'userdata', conta, 'config/localconfig.vdf'))
  return blocoVdf(config, 'UserLocalConfigStore', 'Software', 'Valve', 'Steam', 'apps')
}

/** A Steam já guardou as imagens de três jeitos diferentes, conforme a versão. */
function encontrarImagem(raiz: string, appId: string, nomes: string[]): string | null {
  const cache = join(raiz, 'appcache/librarycache')
  const antiga = join(cache, `${appId}_${nomes[0]}`)
  if (existsSync(antiga)) return antiga
  const pasta = join(cache, appId)
  if (!existsSync(pasta)) return null
  const itens = readdirSync(pasta, { withFileTypes: true })
  const pastas = [pasta, ...itens.filter((i) => i.isDirectory()).map((i) => join(pasta, i.name))]
  for (const nome of nomes) {
    for (const p of pastas) if (existsSync(join(p, nome))) return join(p, nome)
  }
  return null
}

const inteiro = (texto: string | undefined) => {
  const n = Number(texto)
  return Number.isSafeInteger(n) && n > 0 ? n : 0
}

/** Jogos instalados, com as horas de `steamId` ou, sem ele, da última conta que usou a Steam aqui. */
export function lerJogosSteam(raiz: string, steamId?: string): JogoSteam[] {
  const uso = usoDaConta(raiz, steamId)
  const jogos = new Map<string, JogoSteam>()
  for (const pasta of pastasDeJogos(raiz)) {
    for (const arquivo of readdirSync(pasta)) {
      if (!/^appmanifest_\d+\.acf$/i.test(arquivo)) continue
      const app = blocoVdf(lerArquivoVdf(join(pasta, arquivo)), 'AppState')
      const appId = textoVdf(app, 'appid')
      const nome = textoVdf(app, 'name')
      if (!appId || !/^\d+$/.test(appId) || !nome || FERRAMENTAS.test(nome)) continue
      if (!(inteiro(textoVdf(app, 'StateFlags')) & INSTALADO)) continue

      const meuUso = blocoVdf(uso, appId)
      const instalacao = textoVdf(app, 'installdir')
      const ultima = inteiro(textoVdf(meuUso, 'LastPlayed'))
      jogos.set(appId, {
        appId,
        nome,
        segundosJogados: inteiro(textoVdf(meuUso, 'Playtime')) * 60,
        ultimaVez: ultima ? new Date(ultima * 1000).toISOString() : null,
        capa: encontrarImagem(raiz, appId, CAPAS),
        arte: encontrarImagem(raiz, appId, ARTES),
        pasta: instalacao && basename(instalacao) === instalacao ? join(pasta, 'common', instalacao) : null,
        prefixo: join(pasta, 'compatdata', appId)
      })
    }
  }
  return [...jogos.values()]
}

export const maisRecente = (a: string | null, b: string | null) => (a && b ? (a > b ? a : b) : (a ?? b))

/** Junta os jogos instalados com os da conta. Os dois lados podem estar desatualizados. */
export function juntarJogosSteam(instalados: JogoSteam[], daConta: JogoDaConta[]): JogoSteamNaLista[] {
  const jogos = new Map<string, JogoSteamNaLista>()
  for (const j of instalados) jogos.set(j.appId, { ...j, instalado: true })
  for (const { appId, nome, minutosJogados, ultimaVez } of daConta) {
    const local = jogos.get(appId)
    jogos.set(appId, {
      appId,
      nome: local?.nome ?? nome,
      segundosJogados: Math.max(local?.segundosJogados ?? 0, minutosJogados * 60),
      ultimaVez: maisRecente(local?.ultimaVez ?? null, ultimaVez),
      capa: local?.capa ?? null,
      arte: local?.arte ?? null,
      pasta: local?.pasta ?? null,
      prefixo: local?.prefixo ?? null,
      instalado: local !== undefined
    })
  }
  return [...jogos.values()]
}
