import type { Dirent } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { basename, extname, join, relative, sep } from 'node:path'

/** Pastas em que nada é save, ou que são de outros programas e mudam o tempo todo. */
const IGNORADAS =
  /^(\..*|.*cache.*|logs?|temp|tmp|crash.*|.*reports?|shaders?|node_modules|telemetry|webview2?|ebwebview|blob_storage|indexeddb|local storage|session storage|service worker|packages|microsoft|google|mozilla|bravesoftware|opera software|vivaldi|chromium|firefox|discord.*|slack|spotify|nvidia.*|amd|intel|kymera.*|steam|epicgameslauncher|onedrive|dropbox|programs|code|trash|baloo|akonadi)$/i
const PASTA_DE_SAVE = /^(saves?|save[-_ ]?games?|saved[-_ ]?games?|save[-_ ]?data|save[-_ ]?files?|savefiles?|gamesaves?)$/i
const ARQUIVO_DE_SAVE = /\.(sav|save|savegame|savedata|sl2|es3|ess|rpgsave|rmmzsave|rvdata2|gvas|slot)$/i
const NAO_E_SAVE = /\.(log|txt|dmp|mdmp|tmp|lock|ldb|ini|cfg|config|conf|etl|exe|dll|so|pak|png|jpe?g|webp|mp4|pma|db-wal|db-shm)$/i

const PROFUNDIDADE = 7
const MAXIMO_DE_ITENS = 60_000
/** O relógio do disco pode ser menos exato que o do sistema. */
const FOLGA_MS = 2_000

const PONTOS_DO_NOME = 4
const PONTOS_DE_SAVE = 3
/** Tem o nome do jogo e cara de save. */
export const CLARO = PONTOS_DO_NOME + PONTOS_DE_SAVE

export interface Candidata {
  pasta: string
  pontos: number
}

export interface Procura {
  /** Pastas em que os jogos costumam guardar saves. */
  raizes: string[]
  /** A do próprio jogo, em que tudo é dele. */
  doJogo: string | null
  /** Nomes do jogo, só com letras e números minúsculos. */
  nomes: string[]
  /** Quando a partida começou, em milissegundos. */
  desde: number
}

const simples = (texto: string) =>
  texto
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')

/** Arquivos que mudaram desde a hora pedida. Não entra em atalhos. */
async function recentes(raiz: string, desde: number, restam: { itens: number }): Promise<string[]> {
  const achados: string[] = []
  let nivel = [raiz]
  for (let fundo = 0; fundo < PROFUNDIDADE && nivel.length > 0; fundo++) {
    const proximo: string[] = []
    for (const pasta of nivel) {
      const itens: Dirent[] = await readdir(pasta, { withFileTypes: true }).catch(() => [])
      restam.itens -= itens.length
      if (restam.itens < 0) return achados
      for (const item of itens) {
        const caminho = join(pasta, item.name)
        if (item.isDirectory()) {
          if (!IGNORADAS.test(item.name)) proximo.push(caminho)
        } else if (item.isFile() && !NAO_E_SAVE.test(item.name)) {
          const info = await stat(caminho).catch(() => null)
          if (info && info.size > 0 && info.mtimeMs >= desde - FOLGA_MS) achados.push(caminho)
        }
      }
    }
    nivel = proximo
  }
  return achados
}

/** A pasta do save em que o arquivo está, e o quanto ela parece ser deste jogo. */
function avaliar(raiz: string, arquivo: string, dentroDoJogo: boolean, nomes: string[]): Candidata | null {
  const partes = relative(raiz, arquivo).split(sep)
  const nome = partes.pop()!
  const deSave = partes.findIndex((p) => PASTA_DE_SAVE.test(p))
  // Um arquivo solto em Documentos levaria a pasta inteira.
  if (partes.length === 0 && !dentroDoJogo) return null
  const doNome = dentroDoJogo || partes.some((p) => nomes.some((n) => simples(p).includes(n)))
  const temCara = deSave >= 0 || ARQUIVO_DE_SAVE.test(nome) || /save/i.test(basename(nome, extname(nome)))
  // Na pasta do jogo, muita coisa muda sem ser save.
  if (dentroDoJogo && (!temCara || partes.length === 0)) return null
  const pontos = (doNome ? PONTOS_DO_NOME : 0) + (temCara ? PONTOS_DE_SAVE : 0)
  if (pontos === 0) return null
  return { pasta: join(raiz, ...(deSave >= 0 ? partes.slice(0, deSave + 1) : partes)), pontos }
}

/**
 * Pastas em que o jogo gravou durante a partida, da mais provável para a menos. Só olha as datas dos arquivos, e nunca
 * abre nenhum.
 */
export async function procurarOndeGravou({ raizes, doJogo, nomes, desde }: Procura): Promise<Candidata[]> {
  const uteis = nomes.filter((n) => n.length >= 4)
  const achadas = new Map<string, number>()
  const restam = { itens: MAXIMO_DE_ITENS }
  for (const raiz of new Set(doJogo ? [doJogo, ...raizes] : raizes)) {
    for (const arquivo of await recentes(raiz, desde, restam)) {
      const candidata = avaliar(raiz, arquivo, raiz === doJogo, uteis)
      if (candidata) achadas.set(candidata.pasta, Math.max(candidata.pontos, achadas.get(candidata.pasta) ?? 0))
    }
  }
  const lista = [...achadas].map(([pasta, pontos]) => ({ pasta, pontos }))
  return (
    lista
      // A pasta de fora já leva a de dentro.
      .filter((c) => !lista.some((o) => o !== c && o.pontos >= c.pontos && c.pasta.startsWith(o.pasta + sep)))
      .sort((a, b) => b.pontos - a.pontos || a.pasta.localeCompare(b.pasta))
  )
}

/** A pasta do save, se não houver dúvida. */
export function escolherClara(candidatas: Candidata[]): string | null {
  const claras = candidatas.filter((c) => c.pontos >= CLARO)
  return claras.length === 1 ? claras[0]!.pasta : null
}
