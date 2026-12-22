import { expect, it } from 'vitest'
import { formatarTempo, formatarUltimaVez, iniciais, normalizar } from '../src/renderer/src/formato'

it('formata o tempo jogado', () => {
  expect(formatarTempo(59)).toBe('Menos de 1 min')
  expect(formatarTempo(3599)).toBe('59 min')
  expect(formatarTempo(7300)).toBe('2 h')
})

it('formata a última vez pelo dia do calendário', () => {
  const agora = new Date(2026, 5, 10, 0, 30)
  expect(formatarUltimaVez(null, agora)).toBe('Nunca jogado')
  expect(formatarUltimaVez(new Date(2026, 5, 10, 0, 5).toISOString(), agora)).toBe('Jogado hoje')
  expect(formatarUltimaVez(new Date(2026, 5, 9, 23, 50).toISOString(), agora)).toBe('Jogado ontem')
  expect(formatarUltimaVez(new Date(2026, 5, 7).toISOString(), agora)).toBe('Jogado há 3 dias')
  expect(formatarUltimaVez(new Date(2026, 0, 2).toISOString(), agora)).toBe('Jogado em 02/01/2026')
})

it('busca sem acentos e gera iniciais', () => {
  expect(normalizar('Ação Épica')).toBe('acao epica')
  expect(iniciais('Hollow Knight: Silksong')).toBe('HK')
  expect(iniciais('– Órbita')).toBe('Ó')
})
