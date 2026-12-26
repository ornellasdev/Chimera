import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, normalize, sep } from 'node:path'
import { promisify } from 'node:util'
import type { Comando } from './comando'

export interface JogoEpic {
  id: `epic:${string}`
  origem: 'epic'
  nome: string
  pasta: string
  /** Endereço que pede à Epic para abrir o jogo. */
  endereco: string
}

export interface JogoGog {
  id: `gog:${string}`
  origem: 'gog'
  nome: string
  pasta: string
  comando: Comando
}

export interface JogoBattleNet {
  id: `battlenet:${string}`
  origem: 'battlenet'
  nome: string
  pasta: string
  /** O programa do Battle.net, que abre o jogo com estes argumentos. Só no Windows. */
  programa: string | null
  argumentos: string[]
  /** Windows simulado em que o jogo está no Linux. */
  prefixo: string | null
}

export type JogoLoja = JogoEpic | JogoGog | JogoBattleNet

const executar = promisify(execFile)
const REGISTRO_GOG = 'HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games'
/** Lista de programas instalados do Windows, em que o Battle.net anota cada jogo dele. */
const REGISTROS_DOS_PROGRAMAS = ['HKLM\\SOFTWARE\\WOW6432Node', 'HKLM\\SOFTWARE'].map(
  (raiz) => `${raiz}\\Microsoft\\Windows\\CurrentVersion\\Uninstall`
)
/** O nome que o Battle.net usa para abrir cada jogo não é o mesmo com que ele o instala. */
const CODIGOS_DO_BATTLENET: Record<string, string | undefined> = {
  anbs: 'ANBS', aqua: 'AQUA', aris: 'ARIS', arkansas: 'ARK', auks: 'AUKS', d1: 'D1', diablo3: 'D3', fen: 'Fen', fenris: 'Fen',
  fore: 'FORE', gryphon: 'GRY', heroes: 'Hero', hs_beta: 'WTCG', lazarus: 'LAZR', libra: 'LBRA', odin: 'ODIN',
  osi: 'OSI', pinta: 'PNTA', prometheus: 'Pro', rtro: 'RTRO', s1: 'S1', s2: 'S2', scorpio: 'SCOR', viper: 'VIPR',
  w1: 'W1', w1r: 'W1R', w2: 'W2', w2r: 'W2R', w3: 'W3', wlby: 'WLBY', wow: 'WoW', zeus: 'ZEUS'
}

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const limparNome = (nome: string) => nome.replace(/[™®©]/g, '').trim()

/** Os arquivos da GOG usam `\`, e os testes também rodam no Linux. */
const dentro = (pasta: string, caminho: string) => join(pasta, caminho.replaceAll('\\', sep))

function lerJson(arquivo: string): Record<string, unknown> | undefined {
  try {
    const dados: unknown = JSON.parse(readFileSync(arquivo, 'utf8').replace(/^\ufeff/, ''))
    return typeof dados === 'object' && dados !== null ? (dados as Record<string, unknown>) : undefined
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error(`Não foi possível ler ${arquivo}:`, erro)
    }
    return undefined
  }
}

/** Extras, ferramentas da Unreal e instalações pela metade também têm manifesto. */
function ehJogoEpic(item: Record<string, unknown>): boolean {
  const categorias = Array.isArray(item.AppCategories) ? item.AppCategories : []
  if (item.bIsIncompleteInstall === true || texto(item.AppName).startsWith('UE_')) return false
  if (categorias.includes('addons') && !categorias.includes('addons/launchable')) return false
  return !['plugins', 'plugins/engine', 'engines'].some((c) => categorias.includes(c))
}

/** Lê os manifestos que a Epic grava para cada jogo instalado. */
export function lerJogosEpic(manifestos: string): JogoEpic[] {
  if (!existsSync(manifestos)) return []
  const jogos = new Map<string, JogoEpic>()
  for (const arquivo of readdirSync(manifestos).sort()) {
    if (!arquivo.endsWith('.item')) continue
    const item = lerJson(join(manifestos, arquivo))
    if (!item || !ehJogoEpic(item)) continue
    const app = texto(item.AppName)
    const nome = limparNome(texto(item.DisplayName))
    const pasta = texto(item.InstallLocation)
    if (!app || !nome || !pasta || jogos.has(app) || !existsSync(pasta)) continue

    const partes = [texto(item.CatalogNamespace), texto(item.CatalogItemId), app]
    const caminho = (partes.every(Boolean) ? partes : [app]).map(encodeURIComponent).join('%3A')
    jogos.set(app, {
      id: `epic:${app}`,
      origem: 'epic',
      nome,
      pasta: normalize(pasta),
      endereco: `com.epicgames.launcher://apps/${caminho}?action=launch&silent=true`
    })
  }
  return [...jogos.values()]
}

/** Lê os textos de um arquivo `.reg`: nome de cada chave e os valores dela. O do Wine tem a data ao lado da chave. */
function lerRegistro(conteudo: string): Map<string, Record<string, string>> {
  const chaves = new Map<string, Record<string, string>>()
  let valores: Record<string, string> = {}
  for (const linha of conteudo.split(/\r?\n/)) {
    const chave = /^\[(.+)\](?: \d+)?$/.exec(linha)?.[1]
    if (chave) chaves.set(chave, (valores = {}))
    const [, nome, valor] = /^"((?:[^"\\]|\\.)*)"="((?:[^"\\]|\\.)*)"$/.exec(linha) ?? []
    if (nome && valor !== undefined) valores[nome.toLowerCase()] = valor.replace(/\\(?:x([\da-f]{1,4})|(.))/gi, (_, letra, outra) => (letra ? String.fromCharCode(parseInt(letra, 16)) : outra))
  }
  return chaves
}

/** Comando principal do jogo, que a GOG descreve em `goggame-<id>.info`. */
function comandoGog(id: string, valores: Record<string, string>): Comando | undefined {
  const raiz = valores.path!
  const tarefas = lerJson(join(raiz, `goggame-${id}.info`))?.playTasks
  const principal = (Array.isArray(tarefas) ? tarefas : []).find(
    (t) => t?.isPrimary === true && t.type === 'FileTask' && texto(t.path)
  )
  const programa = principal ? dentro(raiz, texto(principal.path)) : normalize(valores.exe || raiz)
  if (programa === normalize(raiz) || !existsSync(programa)) return undefined

  const argumentos = texto(principal ? principal.arguments : valores.launchparam)
  const trabalho = texto(principal?.workingDir)
  const pasta = trabalho ? dentro(raiz, trabalho) : dirname(programa)
  return {
    programa,
    argumentos: argumentos ? [argumentos] : [],
    pasta: existsSync(pasta) ? pasta : dirname(programa),
    literal: true
  }
}

/** Lê os jogos da GOG do registro do Windows, no formato `.reg`. */
export function lerJogosGog(registro: string): JogoGog[] {
  const jogos: JogoGog[] = []
  for (const [chave, valores] of lerRegistro(registro)) {
    const id = /\\Games\\(\d+)$/i.exec(chave)?.[1]
    const nome = limparNome(valores.gamename ?? '')
    if (!id || !nome || valores.dependson || !valores.path || !existsSync(valores.path)) continue
    const comando = comandoGog(id, valores)
    if (comando) jogos.push({ id: `gog:${id}`, origem: 'gog', nome, pasta: normalize(valores.path), comando })
  }
  return jogos
}

/** Lê os jogos do Battle.net da lista de programas instalados do Windows, ou de um Windows simulado do Linux. */
export function lerJogosBattleNet(registros: string[], prefixo: string | null = null): JogoBattleNet[] {
  const jogos = new Map<string, { nome: string; pasta: string }>()
  let programa: string | null = null
  for (const registro of registros) {
    for (const valores of lerRegistro(registro).values()) {
      const codigo = /Blizzard Uninstaller\.exe.*--uid=([\w.-]+)/i.exec(valores.uninstallstring ?? '')?.[1]?.toLowerCase()
      const nome = limparNome(valores.displayname ?? '')
      const instalado = valores.installlocation?.replace(/[\\/]+$/, '')
      if (!codigo || !nome || !instalado) continue
      const pasta = prefixo ? noPrefixo(prefixo, instalado) : normalize(instalado)
      if (!existsSync(pasta)) continue
      if (codigo !== 'battle.net') jogos.set(codigo, { nome, pasta })
      else if (existsSync(join(pasta, 'Battle.net.exe'))) programa = join(pasta, 'Battle.net.exe')
    }
  }
  return [...jogos].map(([codigo, { nome, pasta }]) => {
    const abrir = CODIGOS_DO_BATTLENET[codigo]
    return {
      id: `battlenet:${codigo}`,
      origem: 'battlenet',
      nome,
      pasta,
      programa: prefixo ? null : programa,
      // Em um jogo que o Kymera ainda não conhece, o Battle.net abre, e a pessoa clica em Jogar nele.
      argumentos: abrir ? [`--exec="launch ${abrir}"`] : [],
      prefixo
    }
  })
}

/** `C:\Jogos` de um Windows simulado, no caminho do Linux. */
function noPrefixo(prefixo: string, caminho: string): string {
  const [disco = '', ...partes] = caminho.split('\\')
  return join(prefixo, disco.toLowerCase() === 'c:' ? 'drive_c' : join('dosdevices', disco.toLowerCase()), ...partes)
}

/** Pastas em que cada programa do Linux guarda os Windows simulados dele. */
const PASTAS_DE_PREFIXOS = [
  'Games',
  'Games/Heroic/Prefixes',
  'Games/Heroic/Prefixes/default',
  'Games/umu',
  'Faugus',
  '.local/share/wineprefixes',
  '.local/share/bottles/bottles',
  '.var/app/com.usebottles.bottles/data/bottles/bottles',
  '.local/share/Steam/steamapps/compatdata',
  '.var/app/com.valvesoftware.Steam/.local/share/Steam/steamapps/compatdata'
]

/** No Linux, o Battle.net roda dentro de um Windows simulado, criado pelo Lutris, pela Steam ou por outro programa. */
export function lerBattleNetDoLinux(casa = homedir()): JogoBattleNet[] {
  const candidatas = PASTAS_DE_PREFIXOS.flatMap((nome) => {
    try {
      return readdirSync(join(casa, nome)).map((filha) => join(casa, nome, filha))
    } catch {
      return []
    }
  })
  const jogos = new Map<string, JogoBattleNet>()
  for (const pasta of [join(casa, '.wine'), ...candidatas]) {
    for (const prefixo of [pasta, join(pasta, 'pfx')]) {
      // O registro é grande, e a Steam cria um prefixo por jogo: só vale abrir o de quem tem o Battle.net.
      if (!existsSync(join(prefixo, 'drive_c/ProgramData/Battle.net'))) continue
      try {
        for (const jogo of lerJogosBattleNet([readFileSync(join(prefixo, 'system.reg'), 'utf8')], prefixo)) {
          if (!jogos.has(jogo.id)) jogos.set(jogo.id, jogo)
        }
      } catch (erro) {
        console.error(`Não foi possível ler os jogos do Battle.net em ${prefixo}:`, erro)
      }
    }
  }
  return [...jogos.values()]
}

/** O `reg export` grava em UTF-16, então acentos nos nomes e nas pastas não se perdem. */
async function doWindows<T>(chaves: string[], ler: (registros: string[]) => T): Promise<T> {
  const pasta = mkdtempSync(join(tmpdir(), 'kymera-lojas-'))
  try {
    const arquivos = chaves.map((_, i) => join(pasta, `${i}.reg`))
    // Sem a chave no registro, o comando falha e o arquivo não existe: a loja não tem jogos aqui.
    await Promise.allSettled(chaves.map((c, i) => executar('reg', ['export', c, arquivos[i]!, '/y'], { windowsHide: true })))
    return ler(arquivos.filter((a) => existsSync(a)).map((a) => readFileSync(a, 'utf16le')))
  } finally {
    rmSync(pasta, { recursive: true, force: true })
  }
}

/** Jogos da Epic, da GOG e do Battle.net instalados. No Linux, só os do Battle.net são procurados. */
export async function lerJogosDasLojas(): Promise<JogoLoja[]> {
  const { KYMERA_PASTA_EPIC, KYMERA_REGISTRO_GOG, KYMERA_REGISTRO_BATTLENET, PROGRAMDATA } = process.env
  const windows = process.platform === 'win32'
  const manifestos =
    KYMERA_PASTA_EPIC ??
    (windows
      ? join(PROGRAMDATA ?? 'C:\\ProgramData', 'Epic\\EpicGamesLauncher\\Data\\Manifests')
      : undefined)
  const doRegistro = async <J>(copia: string | undefined, chaves: string[], ler: (registros: string[]) => J[]) =>
    copia ? (existsSync(copia) ? ler([readFileSync(copia, 'utf16le')]) : []) : windows ? doWindows(chaves, ler) : []
  const [gog, battlenet] = await Promise.all([
    doRegistro(KYMERA_REGISTRO_GOG, [REGISTRO_GOG], (registros) => registros.flatMap(lerJogosGog)),
    process.platform === 'linux' && !KYMERA_REGISTRO_BATTLENET
      ? lerBattleNetDoLinux()
      : doRegistro(KYMERA_REGISTRO_BATTLENET, REGISTROS_DOS_PROGRAMAS, (registros) => lerJogosBattleNet(registros))
  ])
  return [...(manifestos ? lerJogosEpic(manifestos) : []), ...gog, ...battlenet]
}
