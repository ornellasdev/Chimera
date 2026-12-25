import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { AvisosDaChamada, type Cena } from '../src/renderer/src/voz/avisos'

const sala = (canal = 1) => ({ onde: { canal } })
const pessoa = (id: string, entrou = 1) => ({ id, eu: id === 'ana', entrou })
const cena = (pessoas: string[] = [], mais: Partial<Cena> = {}): Cena => ({
  situacao: 'conectada',
  sala: sala(),
  pessoas: pessoas.map((id) => pessoa(id)),
  caidas: new Set(),
  ...mais
})
const FORA: Cena = { situacao: 'parada', sala: null, pessoas: [], caidas: new Set() }

let sons: string[] = []
let avisos: AvisosDaChamada
const receber = (...cenas: Cena[]) => {
  sons = []
  for (const c of cenas) avisos.receber(c)
  return sons
}
const entrar = (...pessoas: string[]) => receber(cena([], { situacao: 'entrando' }), cena(), cena(['ana', ...pessoas]))

beforeEach(() => {
  vi.useFakeTimers()
  avisos = new AvisosDaChamada((som) => sons.push(som))
})
afterEach(() => vi.useRealTimers())

it('toca um som só ao entrar, mesmo com gente na sala, e outro ao sair', () => {
  expect(entrar('caio', 'duda')).toEqual(['entrou'])
  expect(receber(FORA)).toEqual(['saiu'])
})

it('não toca nada quando a entrada não dá certo', () => {
  expect(receber(cena([], { situacao: 'entrando' }), FORA)).toEqual([])
})

it('avisa quem entra, quem sai e quem volta', () => {
  entrar('caio')
  expect(receber(cena(['ana', 'caio', 'duda']))).toEqual(['entrou'])
  expect(receber(cena(['ana', 'caio']))).toEqual(['saiu'])
  expect(receber(cena(['ana', 'caio', 'duda']))).toEqual(['voltou'])
  receber(cena(['ana', 'caio']))
  vi.advanceTimersByTime(6 * 60_000)
  expect(receber(cena(['ana', 'caio', 'duda']))).toEqual(['entrou'])
  // A mesma pessoa, com outra entrada, abriu o Kymera de novo.
  expect(receber(cena([], { pessoas: [pessoa('ana'), pessoa('caio', 9), pessoa('duda')] }))).toEqual(['voltou'])
})

it('a queda toca depois de um tempo, e a volta só se a queda tocou', () => {
  entrar('caio')
  const caido = cena(['ana', 'caio'], { situacao: 'voltando', caidas: new Set(['caio']) })
  expect(receber(caido)).toEqual([])
  vi.advanceTimersByTime(3_000)
  expect(sons).toEqual(['caiu'])
  vi.advanceTimersByTime(30_000)
  expect(receber(caido, cena(['ana', 'caio']))).toEqual(['voltou'])

  receber(caido)
  vi.advanceTimersByTime(1_000)
  receber(cena(['ana', 'caio']))
  vi.advanceTimersByTime(10_000)
  expect(sons).toEqual([])
})

it('quem sai derruba a conexão, e isso não é uma queda', () => {
  entrar('caio')
  receber(cena(['ana', 'caio'], { situacao: 'voltando', caidas: new Set(['caio']) }))
  avisos.receber(cena(['ana']))
  vi.advanceTimersByTime(10_000)
  expect(sons).toEqual(['saiu'])
})

it('voltar logo para a mesma sala tem o som de volta, e para outra sala, não', () => {
  entrar()
  receber(FORA)
  expect(entrar()).toEqual(['voltou'])
  receber(FORA)
  expect(receber(cena([], { situacao: 'entrando', sala: sala(2) }), cena([], { sala: sala(2) }))).toEqual(['entrou'])
})
