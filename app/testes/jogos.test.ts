import { expect, it } from 'vitest'
import type { JogoNaTela } from '../src/compartilhado/api'
import { contarConquistas, escolherJogos, jogadosRecentemente, maisJogados, pertoDeCompletar } from '../src/renderer/src/jogos'
import { atividades, maisRaras, vitrine, type ConquistaComJogo } from '../src/renderer/src/colecao'
import { calcularNivel, faixaDoNivel, FAIXAS, type Faixa } from '../src/renderer/src/nivel'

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
  expect(calcularNivel([], [])).toEqual({ numero: 1, feito: 0, meta: 100 })
  // 32 conquistas, a platina delas e 2 horas dão 3.200 + 3.200 + 100 XP.
  const completo = [jogo('A', { segundosJogados: 2 * 3600, conquistas: { feitas: 32, total: 32 } })]
  expect(calcularNivel(completo, [])).toEqual({ numero: 31, feito: 20, meta: 340 })
  // Sem a última conquista não há bônus: 3.100 XP.
  const quase = [jogo('B', { conquistas: { feitas: 31, total: 32 } })]
  expect(calcularNivel(quase, [])).toEqual({ numero: 19, feito: 76, meta: 244 })
  // 4.087.950 XP.
  expect(calcularNivel([jogo('C', { segundosJogados: 81_759 * 3600 })], [])).toEqual({ numero: 1000, feito: 42, meta: 8092 })
})

it('soma o RetroAchievements sem contar duas vezes o jogo de emulador da biblioteca', () => {
  const doSite = (id: number, feitas: number, total: number) => ({ id, nome: `Jogo ${id}`, console: 'NES', icone: null, feitas, total, ultima: null })
  const jogos = [
    jogo('A', { conquistas: { feitas: 10, total: 20 } }),
    jogo('B', { origem: 'emulador', segundosJogados: 2 * 3600, conquistas: { feitas: 5, total: 5 } })
  ]
  const retro = [doSite(1, 5, 5), doSite(2, 7, 9)]
  expect(contarConquistas(jogos, retro)).toEqual({ feitas: 22, platinas: 1, comPlatina: 5 })
  // 22 conquistas, a platina de 5 e 2 horas dão 2.800 XP, os mesmos de 28 conquistas.
  expect(calcularNivel(jogos, retro)).toEqual(calcularNivel([jogo('C', { conquistas: { feitas: 28, total: 40 } })], []))
})

it('muda a cor e a borda a cada 10 níveis', () => {
  const faixas = [1, 9, 10, 99, 100, 199, 200, 999, 1000, 2500].map((n) => FAIXAS.indexOf(faixaDoNivel(n)))
  expect(faixas).toEqual([0, 0, 1, 9, 10, 19, 20, 99, 100, 100])
  expect(new Set(FAIXAS.map((f) => JSON.stringify(f))).size).toBe(101)
  const forma = ({ cores: _, ...resto }: Faixa) => JSON.stringify(resto)
  for (let i = 1; i < FAIXAS.length; i++) {
    expect(forma(FAIXAS[i]!)).not.toBe(forma(FAIXAS[i - 1]!))
    expect(FAIXAS[i]!.cores).not.toEqual(FAIXAS[i - 1]!.cores)
  }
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
