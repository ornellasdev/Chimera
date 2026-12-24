import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { lerAbertoNoLinux, lerRunningAppId } from '../src/main/steam-aberto'

let proc: string
beforeEach(() => {
  proc = mkdtempSync(join(tmpdir(), 'proc-'))
})
afterEach(() => rmSync(proc, { recursive: true, force: true }))

const processo = (pid: string, ...argumentos: string[]) => {
  mkdirSync(join(proc, pid))
  writeFileSync(join(proc, pid, 'cmdline'), argumentos.join('\0') + '\0')
}

it('acha no Linux o jogo que a Steam abriu', async () => {
  processo('1', '/sbin/init')
  mkdirSync(join(proc, 'sys'))
  // Um processo que fechou no meio da leitura.
  mkdirSync(join(proc, '2'))
  processo('3', 'grep', 'SteamLaunch AppId=99')
  expect(await lerAbertoNoLinux(proc)).toBeNull()
  processo('40', '/home/ana/.local/share/Steam/ubuntu12_32/reaper', 'SteamLaunch', 'AppId=570', '--', 'dota.sh')
  expect(await lerAbertoNoLinux(proc)).toBe('570')
})

it('lê no Windows o número que a Steam grava no registro', () => {
  const saida = (valor: string) =>
    `\r\nHKEY_CURRENT_USER\\Software\\Valve\\Steam\r\n    RunningAppID    REG_DWORD    ${valor}\r\n\r\n`
  expect(lerRunningAppId(saida('0x23a'))).toBe('570')
  expect(lerRunningAppId(saida('0x0'))).toBeNull()
  expect(lerRunningAppId('')).toBeNull()
})
