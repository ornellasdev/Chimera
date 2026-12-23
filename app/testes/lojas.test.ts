import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lerJogosEpic, lerJogosGog } from '../src/main/lojas'
import { criarEpic, criarGog } from './lojas-de-mentira.mjs'

let pasta: string
beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'lojas-'))
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(pasta, { recursive: true, force: true })
})

describe('Epic', () => {
  it('traz só os jogos inteiros que ainda estão no disco', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { manifestos, jogo } = criarEpic(pasta)
    expect(lerJogosEpic(manifestos)).toEqual([
      {
        id: 'epic:Aurora',
        origem: 'epic',
        nome: 'Aurora Ação',
        pasta: jogo,
        endereco:
          'com.epicgames.launcher://apps/espaco%3Aitem%3AAurora?action=launch&silent=true'
      }
    ])
  })

  it('não tem jogos quando a Epic não está instalada', () => {
    expect(lerJogosEpic(join(pasta, 'nada'))).toEqual([])
  })
})

describe('GOG', () => {
  it('traz os jogos do registro, sem extras, com o comando que os abre', () => {
    const jogos = join(pasta, 'Jogos da GOG')
    expect(lerJogosGog(criarGog(pasta))).toEqual([
      {
        id: 'gog:111',
        origem: 'gog',
        nome: 'Vale É "II"',
        comando: {
          programa: join(jogos, 'Vale É/bin/vale.sh'),
          argumentos: ['-conf "a b"'],
          pasta: join(jogos, 'Vale É/bin'),
          literal: true
        }
      },
      {
        id: 'gog:222',
        origem: 'gog',
        nome: 'Antigo',
        comando: {
          programa: join(jogos, 'Antigo/antigo.exe'),
          argumentos: [],
          pasta: join(jogos, 'Antigo'),
          literal: true
        }
      }
    ])
  })

  it('não tem jogos quando a GOG não está no registro', () => {
    expect(lerJogosGog(join(pasta, 'nada.reg'))).toEqual([])
  })
})
