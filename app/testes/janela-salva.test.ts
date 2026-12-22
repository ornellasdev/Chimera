import { describe, expect, it } from 'vitest'
import { JANELA_PADRAO, restaurarJanela, TAMANHO_MINIMO } from '../src/main/janela-salva'

const tela = { x: 0, y: 0, width: 1920, height: 1080 }

describe('restaurarJanela', () => {
  it('usa o padrão quando os dados são inválidos', () => {
    for (const dados of [null, 'x', {}, { width: 'a', height: 1 }]) {
      expect(restaurarJanela(dados, [tela])).toEqual(JANELA_PADRAO)
    }
  })

  it('mantém posição e tamanho que cabem na tela', () => {
    const dados = { x: 50, y: 40, width: 1200, height: 700, maximizada: true }
    expect(restaurarJanela(dados, [tela])).toEqual(dados)
  })

  it('descarta a posição de um monitor que não existe mais', () => {
    const r = restaurarJanela({ x: 2500, y: 40, width: 1200, height: 700 }, [tela])
    expect(r).toEqual({ width: 1200, height: 700, maximizada: false })
  })

  it('respeita o tamanho mínimo', () => {
    expect(restaurarJanela({ width: 10, height: 10 }, [tela])).toMatchObject(TAMANHO_MINIMO)
  })
})
