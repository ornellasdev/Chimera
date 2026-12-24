import { describe, expect, it } from 'vitest'
import { atuais, AUTOMATICAS_POR_JOGO, comparar, sobrando, type Copia } from '../src/main/saves/copias'

const hora = (n: number) => `2026-03-01T${String(n).padStart(2, '0')}:00:00.000Z`
/** Cópia feita às `n` horas, com o save `resumo`. `ate` é a hora até onde ela conhecia a nuvem. */
const copia = (n: number, computador: string, resumo: string, ate?: number, tipo: Copia['tipo'] = 'automatica'): Copia => ({
  id: `${n}`,
  jogo: 'steam:1',
  nome: 'Farol',
  quando: hora(n),
  computador,
  nomeDoComputador: computador,
  resumo,
  ate: ate === undefined ? '' : hora(ate),
  tamanho: 1,
  arquivos: 1,
  tipo,
  raizes: ['winAppData']
})
const daSala = (local: string | null, copias: Copia[], ate?: number) =>
  comparar({ local, copias, computador: 'sala', ate: ate === undefined ? '' : hora(ate) })

describe('comparar', () => {
  it('conhece os casos de um computador só', () => {
    expect(daSala(null, [])).toBe('sem-save')
    expect(daSala('a', [])).toBe('sem-copia')
    expect(daSala('a', [copia(1, 'sala', 'a')])).toBe('em-dia')
    expect(daSala('b', [copia(1, 'sala', 'a')])).toBe('mudou')
    expect(daSala(null, [copia(1, 'sala', 'a')])).toBe('na-nuvem')
  })

  it('oferece o save novo de outro computador quando o daqui já está dentro dele', () => {
    const copias = [copia(1, 'sala', 'a'), copia(2, 'quarto', 'b', 1)]
    expect(daSala('a', copias)).toBe('nova')
    // Depois de restaurar.
    expect(daSala('b', copias, 2)).toBe('em-dia')
    // E de jogar mais um pouco.
    expect(daSala('c', copias, 2)).toBe('mudou')
  })

  it('pede uma escolha quando os dois lados andaram', () => {
    // Aqui mudou, e lá também.
    expect(daSala('c', [copia(1, 'sala', 'a'), copia(2, 'quarto', 'b', 1)])).toBe('escolher')
    // O outro computador nunca viu o save daqui.
    expect(daSala('a', [copia(1, 'sala', 'a'), copia(2, 'quarto', 'b')])).toBe('escolher')
    // O primeiro contato deste computador com a nuvem.
    expect(daSala('a', [copia(2, 'quarto', 'b')])).toBe('escolher')
  })

  it('não pergunta nada se os dois lados têm o mesmo save', () => {
    expect(daSala('b', [copia(2, 'quarto', 'b')])).toBe('em-dia')
  })
})

it('mostra como atuais só as cópias que nenhuma outra substituiu', () => {
  const copias = [copia(1, 'sala', 'a'), copia(2, 'sala', 'b'), copia(3, 'quarto', 'c')]
  expect(atuais(copias).map((c) => c.id)).toEqual(['3', '2'])
  expect(atuais([...copias, copia(4, 'sala', 'd', 3)]).map((c) => c.id)).toEqual(['4'])
})

it('limpa as automáticas velhas, mas nunca as manuais nem as atuais', () => {
  const doQuarto = copia(0, 'quarto', 'x')
  const manual = copia(1, 'sala', 'm', undefined, 'manual')
  const daqui = Array.from({ length: AUTOMATICAS_POR_JOGO + 1 }, (_, i) => copia(i + 2, 'sala', `${i}`))
  expect(sobrando([doQuarto, manual, ...daqui]).map((c) => c.id)).toEqual(['2'])
})
