import { expect, it } from 'vitest'
import type { JogoNaTela } from '../src/compartilhado/api'
import { escolherJogos, jogadosRecentemente, maisJogados, pertoDeCompletar } from '../src/renderer/src/jogos'
import { atividades, maisRaras, vitrine, type ConquistaComJogo } from '../src/renderer/src/colecao'
import { calcularNivel } from '../src/renderer/src/nivel'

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

it('calcula o nível pelas conquistas, pelos jogos completos e pelas horas', () => {
  expect(calcularNivel([])).toEqual({ numero: 1, feito: 0, meta: 100 })
  // 3 conquistas, um jogo completo e 20 horas dão 300 XP: 100 do nível 1 e 200 do nível 2.
  const jogos = [jogo('A', { segundosJogados: 20 * 3600, conquistas: { feitas: 3, total: 3 } })]
  expect(calcularNivel(jogos)).toEqual({ numero: 3, feito: 0, meta: 300 })
})

const conquista = (nome: string, de: JogoNaTela, raridade: number | null, dia = '2026-01-02'): ConquistaComJogo => ({
  nome,
  jogo: de,
  raridade,
  descricao: null,
  icone: null,
  feitaEm: `${dia}T12:00:00Z`
})

it('a vitrine mostra a mais rara de cada jogo', () => {
  const [a, b] = [jogo('A'), jogo('B')]
  const colecao = [conquista('1', a, 9), conquista('2', a, 1), conquista('3', a, 2), conquista('4', b, 5), conquista('5', b, null)]
  expect(maisRaras(colecao).map((c) => c.nome)).toEqual(['2', '3', '4', '1', '5'])
  expect(vitrine(colecao).map((c) => c.nome)).toEqual(['2', '4'])
})

it('junta a atividade de cada jogo por dia', () => {
  const a = jogo('A', { ultimaVez: '2026-01-02T12:00:00Z' })
  const colecao = [conquista('1', a, 9), conquista('2', a, 1), conquista('3', a, 1, '2026-01-01')]
  const lista = atividades([a, jogo('B')], colecao)
  expect(lista.map((x) => [x.dia, x.conquistas.length])).toEqual([['2026-01-02', 2], ['2026-01-01', 1]])
})
