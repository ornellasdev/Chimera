import { expect, it } from 'vitest'
import type { JogoNaTela } from '../src/compartilhado/api'
import { escolherJogos, jogadosRecentemente, maisJogados, pertoDeCompletar } from '../src/renderer/src/jogos'

const jogo = (nome: string, mudanca: Partial<JogoNaTela> = {}): JogoNaTela => ({
  id: nome,
  origem: 'steam',
  nome,
  segundosJogados: 0,
  ultimaVez: null,
  adicionadoEm: '',
  rodando: false,
  instalado: false,
  capa: null,
  arte: null,
  favorito: false,
  conquistas: null,
  ...mudanca
})
const nomes = (jogos: JogoNaTela[]) => jogos.map((j) => j.nome)

const JOGOS = [
  jogo('Órbita', { origem: 'manual', instalado: true, favorito: true }),
  jogo('Farol', { segundosJogados: 90, ultimaVez: '2026-01-02', conquistas: { feitas: 5, total: 10 } }),
  jogo('Maré', { segundosJogados: 900, conquistas: { feitas: 9, total: 10 } }),
  jogo('Pedra', { ultimaVez: '2026-03-01', conquistas: { feitas: 3, total: 3 } }),
  jogo('Vale', { conquistas: { feitas: 4, total: 10 } })
]

it('filtra, busca e ordena a biblioteca', () => {
  const escolher = (...[busca, filtro]: [string, Parameters<typeof escolherJogos>[2]]) =>
    nomes(escolherJogos(JOGOS, busca, filtro, 'nome'))
  expect(escolher('', 'todos')).toEqual(['Farol', 'Maré', 'Órbita', 'Pedra', 'Vale'])
  expect(escolher(' orb', 'todos')).toEqual(['Órbita'])
  expect(escolher('orb', 'steam')).toEqual([])
  expect(escolher('', 'manual')).toEqual(['Órbita'])
  expect(escolher('', 'instalados')).toEqual(['Órbita'])
  expect(escolher('', 'favoritos')).toEqual(['Órbita'])
  expect(escolher('', 'nunca-jogados')).toEqual(['Órbita', 'Vale'])
  expect(escolher('', 'completos')).toEqual(['Pedra'])
})

it('separa os jogos do início e do perfil', () => {
  expect(nomes(jogadosRecentemente(JOGOS))).toEqual(['Pedra', 'Farol'])
  expect(nomes(maisJogados(JOGOS))).toEqual(['Maré', 'Farol'])
  expect(nomes(pertoDeCompletar(JOGOS))).toEqual(['Maré', 'Farol'])
})
