import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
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

export type JogoLoja = JogoEpic | JogoGog

const executar = promisify(execFile)
const REGISTRO_GOG = 'HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games'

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

/** Lê os textos de um arquivo `.reg`: nome de cada chave e os valores dela. */
function lerRegistro(conteudo: string): Map<string, Record<string, string>> {
  const chaves = new Map<string, Record<string, string>>()
  let valores: Record<string, string> = {}
  for (const linha of conteudo.split(/\r?\n/)) {
    const chave = /^\[(.+)\]$/.exec(linha)?.[1]
    if (chave) chaves.set(chave, (valores = {}))
    const [, nome, valor] = /^"((?:[^"\\]|\\.)*)"="((?:[^"\\]|\\.)*)"$/.exec(linha) ?? []
    if (nome && valor !== undefined) valores[nome.toLowerCase()] = valor.replace(/\\(.)/g, '$1')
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

/** Lê os jogos da GOG de uma cópia do registro do Windows (`.reg`, em UTF-16). */
export function lerJogosGog(registro: string): JogoGog[] {
  if (!existsSync(registro)) return []
  const jogos: JogoGog[] = []
  for (const [chave, valores] of lerRegistro(readFileSync(registro, 'utf16le'))) {
    const id = /\\Games\\(\d+)$/i.exec(chave)?.[1]
    const nome = limparNome(valores.gamename ?? '')
    if (!id || !nome || valores.dependson || !valores.path || !existsSync(valores.path)) continue
    const comando = comandoGog(id, valores)
    if (comando) jogos.push({ id: `gog:${id}`, origem: 'gog', nome, pasta: normalize(valores.path), comando })
  }
  return jogos
}

/** O `reg export` grava em UTF-16, então acentos nos nomes e nas pastas não se perdem. */
async function lerGogDoWindows(): Promise<JogoGog[]> {
  const pasta = mkdtempSync(join(tmpdir(), 'kymera-gog-'))
  const arquivo = join(pasta, 'jogos.reg')
  try {
    await executar('reg', ['export', REGISTRO_GOG, arquivo, '/y'], { windowsHide: true })
    return lerJogosGog(arquivo)
  } catch {
    // Sem a chave no registro, o comando falha: a GOG não tem jogos aqui.
    return []
  } finally {
    rmSync(pasta, { recursive: true, force: true })
  }
}

/** Jogos da Epic e da GOG instalados. As duas lojas só gravam essas listas no Windows. */
export async function lerJogosDasLojas(): Promise<JogoLoja[]> {
  const { KYMERA_PASTA_EPIC, KYMERA_REGISTRO_GOG, PROGRAMDATA } = process.env
  const windows = process.platform === 'win32'
  const manifestos =
    KYMERA_PASTA_EPIC ??
    (windows
      ? join(PROGRAMDATA ?? 'C:\\ProgramData', 'Epic\\EpicGamesLauncher\\Data\\Manifests')
      : undefined)
  const gog = KYMERA_REGISTRO_GOG
    ? lerJogosGog(KYMERA_REGISTRO_GOG)
    : windows
      ? await lerGogDoWindows()
      : []
  return [...(manifestos ? lerJogosEpic(manifestos) : []), ...gog]
}
