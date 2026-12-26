import { spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { abertosNasPastas, acompanharAbertos, estaAberto, lerAbertosNoLinux, PorFora } from '../src/main/por-fora'

let pasta: string
beforeEach(() => void (pasta = mkdtempSync(join(tmpdir(), 'fora-'))))
afterEach(() => rmSync(pasta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }))

it('conta o jogo aberto por fora e termina quando ele fecha', async () => {
  const rodando = new Set<string>()
  const comecar = vi.fn((id: string) => void rodando.add(id))
  const terminar = vi.fn((id: string) => void rodando.delete(id))
  const jogos = [
    { id: 'a', executavel: '/jogos/a' },
    { id: 'b', executavel: '/jogos/b' }
  ]
  const fora = new PorFora({ jogos: () => jogos, dasLojas: () => [], rodando: (id) => rodando.has(id), comecar, terminar })
  // O Kymera abriu este, e quem termina a sessão dele é o próprio processo.
  rodando.add('b')
  await fora.receber(['/jogos/a', '/jogos/b', '/usr/bin/outro'])
  await fora.receber(['/jogos/a', '/jogos/b'])
  expect(comecar.mock.calls).toEqual([['a']])
  await fora.receber([])
  await fora.receber([])
  expect(terminar.mock.calls).toEqual([['a']])
})

it('conta o jogo da loja aberto por fora, sem repetir o que já foi adicionado à mão', async () => {
  const rodando = new Set<string>()
  const fora = new PorFora({
    jogos: () => [{ id: 'mao', executavel: join(pasta, 'Dois', 'dois') }],
    dasLojas: () => [
      { id: 'epic:Um', pasta: join(pasta, 'Um') },
      { id: 'gog:2', pasta: join(pasta, 'Dois') }
    ],
    rodando: (id) => rodando.has(id),
    comecar: (id) => void rodando.add(id),
    terminar: (id) => void rodando.delete(id)
  })
  await fora.receber([join(pasta, 'Um', 'bin', 'um'), join(pasta, 'Dois', 'dois')])
  expect([...rodando].sort()).toEqual(['epic:Um', 'mao'])
  await fora.receber([join(pasta, 'Um', 'CrashReporter')])
  expect([...rodando]).toEqual([])
})

it('reconhece o jogo da loja pela pasta e, se o antitrapaça esconder o caminho, pelo nome', async () => {
  const cod = join(pasta, 'Call of Duty')
  const outro = join(pasta, 'Outro')
  for (const arquivo of ['_retail_/cod.exe', 'codCrashHandler.exe', 'Launcher.exe']) {
    mkdirSync(join(cod, arquivo, '..'), { recursive: true })
    writeFileSync(join(cod, arquivo), '')
  }
  mkdirSync(outro)
  writeFileSync(join(outro, 'Launcher.exe'), '')
  const jogos = [
    { id: 'battlenet:auks', pasta: cod },
    { id: 'epic:Outro', pasta: outro }
  ]
  const ver = async (...abertos: string[]) => [...(await abertosNasPastas(jogos, abertos))]
  expect(await ver('System', 'cod')).toEqual(['battlenet:auks'])
  expect(await ver('codCrashHandler', 'Battle.net')).toEqual([])
  // Os dois jogos têm um programa com este nome.
  expect(await ver('Launcher')).toEqual([])
  expect(await ver(join(outro, 'Launcher.exe'))).toEqual(['epic:Outro'])

  const doWindows = [
    { id: 'fora', pasta: 'D:\\Jogos' },
    { id: 'dentro', pasta: 'D:\\Jogos\\WoW' }
  ]
  const noWindows = async (aberto: string) => [...(await abertosNasPastas(doWindows, [aberto], 'win32'))]
  expect(await noWindows('d:\\jogos\\wow\\Wow.exe')).toEqual(['dentro'])
  expect(await noWindows('D:\\Jogos2\\Wow.exe')).toEqual([])

  const doWine = [{ id: 'battlenet:fenris', pasta: '/casa/Games/battlenet/drive_c/Program Files (x86)/Diablo IV' }]
  const noLinux = async (aberto: string) => [...(await abertosNasPastas(doWine, [aberto], 'linux'))]
  expect(await noLinux('/drive_c/Program Files (x86)/Diablo IV/Diablo IV.exe')).toEqual(['battlenet:fenris'])
  expect(await noLinux('/drive_c/Program Files (x86)/Battle.net/Battle.net.exe')).toEqual([])
})

it('compara os caminhos do Windows sem maiúsculas, e pelo nome se o caminho estiver escondido', () => {
  const jogo = 'C:\\Jogos\\Farol\\Farol.exe'
  expect(estaAberto(jogo, ['c:\\jogos\\farol\\FAROL.EXE'], 'win32')).toBe(true)
  expect(estaAberto(jogo, ['Farol'], 'win32')).toBe(true)
  expect(estaAberto(jogo, ['D:\\Farol\\Farol.exe', 'Farol2'], 'win32')).toBe(false)
})

describe.skipIf(process.platform === 'win32')('no Linux', () => {
  const processo = (pid: string, exe: string, ...argumentos: string[]) => {
    mkdirSync(join(pasta, pid))
    symlinkSync(exe, join(pasta, pid, 'exe'))
    writeFileSync(join(pasta, pid, 'cmdline'), argumentos.join('\0') + '\0')
  }

  it('reconhece o jogo nativo, o roteiro e o do Wine, mas não um editor com o arquivo aberto', async () => {
    processo('1', '/jogos/nativo', 'nativo')
    processo('2', '/usr/bin/bash', '/bin/sh', '/jogos/roteiro.sh')
    processo('3', '/usr/bin/wine64', 'Z:\\jogos\\um.exe')
    processo('4', '/usr/bin/wine64', 'C:\\Jogos\\Dois.exe')
    processo('5', '/usr/bin/kate', 'kate', '/jogos/editado.sh')
    const abertos = await lerAbertosNoLinux(pasta)
    const ver = (e: string) => estaAberto(e, abertos, 'linux')
    for (const e of ['/jogos/nativo', '/jogos/roteiro.sh', '/jogos/um.exe', '/p/drive_c/Jogos/Dois.exe']) {
      expect(ver(e), e).toBe(true)
    }
    expect(ver('/jogos/editado.sh')).toBe(false)
    expect(ver('/outros/um.exe')).toBe(false)
  })
})

it('vê um programa de verdade abrir e fechar', async () => {
  const jogo = join(pasta, process.platform === 'win32' ? 'Jogo.exe' : 'jogo')
  copyFileSync(process.execPath, jogo)
  let aberto: boolean | null = null
  const parar = acompanharAbertos((abertos) => (aberto = estaAberto(jogo, abertos)), () => true, 1_000)
  try {
    await vi.waitFor(() => expect(aberto).toBe(false), 20_000)
    const processo = spawn(jogo, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' })
    await vi.waitFor(() => expect(aberto).toBe(true), 20_000)
    const saiu = new Promise((pronto) => processo.once('exit', pronto))
    processo.kill()
    await saiu
    await vi.waitFor(() => expect(aberto).toBe(false), 20_000)
  } finally {
    parar()
  }
}, 70_000)
