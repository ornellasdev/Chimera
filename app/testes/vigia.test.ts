import { spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { continuaNaPasta } from '../src/main/vigia'

describe.runIf(process.platform === 'win32')('continuaNaPasta', () => {
  let pasta: string
  let jogo: string
  beforeEach(() => {
    pasta = mkdtempSync(join(tmpdir(), 'vigia-'))
    mkdirSync(join(pasta, 'Binaries'))
    jogo = join(pasta, 'Binaries', 'Jogo.exe')
    copyFileSync(process.execPath, jogo)
  })
  afterEach(() => rmSync(pasta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }))

  const abrir = (ms: number) => spawn(jogo, ['-e', `setTimeout(() => {}, ${ms})`], { stdio: 'ignore' })

  it('espera fechar o programa que o iniciador abriu', async () => {
    const desde = Date.now()
    const processo = abrir(12_000)
    let fechou = false
    processo.once('exit', () => (fechou = true))
    expect(await continuaNaPasta(pasta, desde)).toBe(true)
    expect(fechou).toBe(true)
  }, 60_000)

  it('ignora o que já estava aberto antes do jogo', async () => {
    const antigo = abrir(50_000)
    try {
      await new Promise((pronto) => setTimeout(pronto, 3_000))
      expect(await continuaNaPasta(pasta, Date.now())).toBe(false)
    } finally {
      const saiu = new Promise((pronto) => antigo.once('exit', pronto))
      antigo.kill()
      await saiu
    }
  }, 60_000)
})
