import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { lerTasklist, listarNoLinux, reconhecerAberto } from '../src/main/emulador-aberto'

it('reconhece os emuladores no Linux, no Windows e pelo Wine', () => {
  const nome = (programa: string) => reconhecerAberto(['/sbin/init', programa])?.nome
  expect(nome('/usr/bin/retroarch')).toBe('RetroArch')
  expect(nome('/tmp/.mount_pcsx2x/usr/bin/pcsx2-qt')).toBe('PCSX2')
  expect(nome('/app/bin/dolphin-emu')).toBe('Dolphin')
  expect(nome('Dolphin.exe')).toBe('Dolphin')
  expect(nome('Z:\\jogos\\RALibretro.exe')).toBe('Emulador do RetroAchievements')
  expect(nome('/usr/bin/firefox')).toBeUndefined()
  // O gerenciador de arquivos do KDE.
  expect(nome('/usr/bin/dolphin')).toBeUndefined()
})

it('prefere o emulador que tem RetroAchievements', () => {
  expect(reconhecerAberto(['Cemu.exe'])).toEqual({ nome: 'Cemu', temConquistas: false })
  expect(reconhecerAberto(['Cemu.exe', 'duckstation-qt-x64-ReleaseLTCG.exe'])?.nome).toBe('DuckStation')
})

it('lista os programas abertos', async () => {
  const proc = mkdtempSync(join(tmpdir(), 'proc-'))
  mkdirSync(join(proc, '7'))
  writeFileSync(join(proc, '7', 'cmdline'), '/usr/bin/retroarch\0-L\0nucleo.so\0')
  // Um processo que fechou no meio da leitura.
  mkdirSync(join(proc, '8'))
  mkdirSync(join(proc, 'sys'))
  expect(await listarNoLinux(proc)).toEqual(['/usr/bin/retroarch'])
  rmSync(proc, { recursive: true })
  expect(lerTasklist('"System","4","Services","0","1 K"\r\n"pcsx2-qt.exe","42","Console","1","210.000 K"\r\n')).toEqual([
    'System',
    'pcsx2-qt.exe'
  ])
})
