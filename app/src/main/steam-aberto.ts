import { execFile } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

const executar = promisify(execFile)

/** No Linux, a Steam abre todo jogo por um programa que leva o número dele: `reaper SteamLaunch AppId=570`. */
export async function lerAbertoNoLinux(proc = '/proc'): Promise<string | null> {
  for (const pid of await readdir(proc)) {
    if (!/^\d+$/.test(pid)) continue
    // O processo pode fechar durante a leitura.
    const comando = await readFile(join(proc, pid, 'cmdline'), 'utf8').catch(() => '')
    const argumentos = comando.split('\0')
    const inicio = argumentos.indexOf('SteamLaunch')
    const appId = inicio > 0 ? /^AppId=(\d+)$/.exec(argumentos[inicio + 1] ?? '')?.[1] : undefined
    if (appId && appId !== '0') return appId
  }
  return null
}

/** Lê a resposta do `reg query`, como `RunningAppID    REG_DWORD    0x23a`. */
export function lerRunningAppId(saida: string): string | null {
  const numero = Number(/RunningAppID\s+REG_DWORD\s+(0x[\da-f]+)/i.exec(saida)?.[1] ?? 0)
  return numero > 0 ? String(numero) : null
}

/** Número do jogo que a Steam está rodando neste computador, ou `null`. */
export async function lerJogoAbertoNaSteam(): Promise<string | null> {
  try {
    if (process.platform === 'linux') return await lerAbertoNoLinux()
    if (process.platform !== 'win32') return null
    const chave = ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'RunningAppID']
    return lerRunningAppId((await executar('reg', chave, { windowsHide: true })).stdout)
  } catch {
    // Sem a Steam no registro, o comando falha.
    return null
  }
}
