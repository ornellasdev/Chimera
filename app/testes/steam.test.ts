import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { encontrarSteam, lerJogosSteam } from '../src/main/steam'
import { lerVdf } from '../src/main/vdf'
import { criarSteam } from './steam-de-mentira.mjs'

describe('lerVdf', () => {
  it('lê blocos, comentários e caracteres escapados', () => {
    expect(lerVdf('"A"\n{\n// nota\n"Pasta" "C:\\\\Jogos"\n"b" { "c" "" }\n}')).toEqual({
      a: { pasta: 'C:\\Jogos', b: { c: '' } }
    })
  })

  it('recusa arquivos cortados', () => {
    expect(() => lerVdf('"a" { "b" "1"')).toThrow()
    expect(() => lerVdf('"a" "b" }')).toThrow()
  })
})

describe('Steam', () => {
  let pasta: string
  let raiz: string

  beforeEach(() => {
    pasta = mkdtempSync(join(tmpdir(), 'steam-'))
    raiz = criarSteam(pasta)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    rmSync(pasta, { recursive: true, force: true })
  })

  it('só aceita uma pasta que tenha a Steam', () => {
    vi.stubEnv('CHIMERA_PASTA_STEAM', raiz)
    expect(encontrarSteam()).toBe(raiz)
    vi.stubEnv('CHIMERA_PASTA_STEAM', join(pasta, 'nada'))
    expect(encontrarSteam()).toBeNull()
  })

  it('lê os jogos instalados em todos os discos, sem ferramentas nem instalações incompletas', () => {
    const jogos = lerJogosSteam(raiz).sort((a, b) => a.appId.localeCompare(b.appId))
    expect(jogos).toEqual([
      {
        appId: '100',
        nome: 'Farol',
        segundosJogados: 9000,
        ultimaVez: '2026-01-02T03:04:05.000Z',
        capa: join(raiz, 'appcache/librarycache/100/a1b2c3/library_600x900.jpg')
      },
      { appId: '200', nome: 'Dunas "II"', segundosJogados: 0, ultimaVez: null, capa: null }
    ])
  })

  it('mostra os jogos mesmo sem os dados da conta', () => {
    rmSync(join(raiz, 'config'), { recursive: true })
    const farol = lerJogosSteam(raiz).find((j) => j.appId === '100')
    expect(farol).toMatchObject({ segundosJogados: 0, ultimaVez: null })
  })
})
