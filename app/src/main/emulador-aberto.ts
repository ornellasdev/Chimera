import { execFile } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { join, win32 } from 'node:path'
import { promisify } from 'node:util'
import type { EmuladorAberto } from '../compartilhado/api'
import { traduzirMensagem } from '../compartilhado/mensagens'

const executar = promisify(execFile)

/**
 * Emuladores que o Kymera reconhece abertos. Os que têm RetroAchievements são os da página de downloads do
 * site, conferida em dezembro de 2026. `dolphin` sozinho é também o gerenciador de arquivos do KDE.
 */
const EMULADORES: { nome: string; programa: RegExp; temConquistas: boolean }[] = [
  { nome: 'RetroArch', programa: /^retroarch/, temConquistas: true },
  { nome: 'PCSX2', programa: /^pcsx2/, temConquistas: true },
  { nome: 'DuckStation', programa: /^duckstation/, temConquistas: true },
  { nome: 'Dolphin', programa: /^dolphin([-_ ]?emu.*|\.exe)$/, temConquistas: true },
  { nome: 'PPSSPP', programa: /^ppsspp/, temConquistas: true },
  { nome: 'Flycast', programa: /^flycast/, temConquistas: true },
  { nome: 'BizHawk', programa: /^emuhawk/, temConquistas: true },
  { nome: 'SkyEmu', programa: /^skyemu/, temConquistas: true },
  { nome: 'Firelight', programa: /^firelight/, temConquistas: true },
  {
    nome: 'Emulador do RetroAchievements',
    programa: /^(ralibretro|rasnes9x|ravba|rap64|ranes|rapplewin|raquasi88|rameka)/,
    temConquistas: true
  },
  { nome: 'mGBA', programa: /^mgba/, temConquistas: false },
  { nome: 'melonDS', programa: /^melonds/, temConquistas: false },
  { nome: 'Snes9x', programa: /^snes9x/, temConquistas: false },
  { nome: 'RPCS3', programa: /^rpcs3/, temConquistas: false },
  { nome: 'Cemu', programa: /^cemu/, temConquistas: false },
  { nome: 'xemu', programa: /^xemu/, temConquistas: false }
]

/** O emulador entre os programas abertos. Um com RetroAchievements vem antes. */
export function reconhecerAberto(programas: string[]): EmuladorAberto | null {
  // O `win32` entende as duas barras, e pelo Wine o caminho é de Windows.
  const nomes = programas.map((p) => win32.basename(p).toLowerCase())
  const achado = EMULADORES.find(({ programa }) => nomes.some((nome) => programa.test(nome)))
  return achado ? { nome: traduzirMensagem(achado.nome), temConquistas: achado.temConquistas } : null
}

/** O primeiro argumento de cada processo do Linux, que é o caminho do programa. */
export async function listarNoLinux(proc = '/proc'): Promise<string[]> {
  const pids = (await readdir(proc)).filter((pid) => /^\d+$/.test(pid))
  // O processo pode fechar durante a leitura.
  const comandos = await Promise.all(pids.map((pid) => readFile(join(proc, pid, 'cmdline'), 'utf8').catch(() => '')))
  return comandos.map((comando) => comando.split('\0')[0]!).filter(Boolean)
}

/** Lê a resposta do `tasklist`, como `"pcsx2-qt.exe","4242","Console","1","210.000 K"`. */
export const lerTasklist = (saida: string): string[] => [...saida.matchAll(/^"([^"]+)"/gm)].map(([, nome]) => nome!)

/** Emulador aberto agora neste computador, mesmo que não tenha sido pelo Kymera. */
export async function lerEmuladorAberto(): Promise<EmuladorAberto | null> {
  try {
    if (process.platform === 'linux') return reconhecerAberto(await listarNoLinux())
    if (process.platform !== 'win32') return null
    return reconhecerAberto(lerTasklist((await executar('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true })).stdout))
  } catch (erro) {
    console.error('Emuladores abertos:', erro)
    return null
  }
}
