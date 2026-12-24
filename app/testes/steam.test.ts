import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { encontrarSteam, juntarJogosSteam, lerJogosSteam } from '../src/main/steam'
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
    vi.stubEnv('KYMERA_PASTA_STEAM', raiz)
    expect(encontrarSteam()).toBe(raiz)
    vi.stubEnv('KYMERA_PASTA_STEAM', join(pasta, 'nada'))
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
        capa: join(raiz, 'appcache/librarycache/100/a1b2c3/library_600x900.jpg'),
        arte: join(raiz, 'appcache/librarycache/100/d4e5f6/library_hero.jpg'),
        pasta: join(raiz, 'steamapps/common/Jogo 100'),
        prefixo: join(raiz, 'steamapps/compatdata/100')
      },
      {
        appId: '200',
        nome: 'Dunas "II"',
        segundosJogados: 0,
        ultimaVez: null,
        capa: null,
        arte: null,
        pasta: join(pasta, 'Disco 2/steamapps/common/Jogo 200'),
        prefixo: join(pasta, 'Disco 2/steamapps/compatdata/200')
      }
    ])
  })

  it('mostra os jogos mesmo sem os dados da conta', () => {
    rmSync(join(raiz, 'config'), { recursive: true })
    expect(lerJogosSteam(raiz, '76561197960265729').every((j) => j.segundosJogados === 0)).toBe(true)
    const farol = lerJogosSteam(raiz).find((j) => j.appId === '100')
    expect(farol).toMatchObject({ segundosJogados: 0, ultimaVez: null })
  })

  it('junta os jogos instalados com os da conta', () => {
    const daConta = [
      { appId: '100', nome: 'Farol (conta)', minutosJogados: 200, ultimaVez: '2025-01-01T00:00:00.000Z' },
      { appId: '600', nome: 'Maré', minutosJogados: 0, ultimaVez: null }
    ]
    const jogos = juntarJogosSteam(lerJogosSteam(raiz), daConta)
    expect(jogos.map((j) => [j.appId, j.instalado]).sort()).toEqual([
      ['100', true],
      ['200', true],
      ['600', false]
    ])
    expect(jogos.find((j) => j.appId === '100')).toMatchObject({
      nome: 'Farol',
      segundosJogados: 12_000,
      ultimaVez: '2026-01-02T03:04:05.000Z'
    })
  })
})
