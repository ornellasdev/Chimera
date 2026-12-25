import type { Conquistas, JogoDoRetro, JogoNaTela } from '../../compartilhado/api'
import { normalizar } from './formato'
import { localidade } from '../../compartilhado/idioma'

export type Filtro =
  | 'todos'
  | 'instalados'
  | 'favoritos'
  | 'nunca-jogados'
  | 'completos'
  | JogoNaTela['origem']

export type Ordem = 'recentes' | 'nome' | 'tempo'

const completas = ({ feitas, total }: Conquistas) => feitas === total

export const estaCompleto = ({ conquistas }: JogoNaTela) => conquistas !== null && completas(conquistas)

export interface ContagemDeConquistas {
  feitas: number
  platinas: number
  /** Conquistas dos jogos com platina. */
  comPlatina: number
}

/**
 * As conquistas da biblioteca e as do RetroAchievements. Os jogos de emulador da biblioteca já estão na lista do
 * site, então só contam por ela.
 */
export function contarConquistas(jogos: JogoNaTela[], retro: JogoDoRetro[]): ContagemDeConquistas {
  const daBiblioteca = jogos.flatMap((j) => (j.origem !== 'emulador' && j.conquistas ? [j.conquistas] : []))
  const soma = { feitas: 0, platinas: 0, comPlatina: 0 }
  for (const jogo of [...daBiblioteca, ...retro]) {
    soma.feitas += jogo.feitas
    if (!completas(jogo)) continue
    soma.platinas++
    soma.comPlatina += jogo.feitas
  }
  return soma
}

const PASSA: Record<Exclude<Filtro, JogoNaTela['origem']>, (j: JogoNaTela) => boolean> = {
  todos: () => true,
  instalados: (j) => j.instalado,
  favoritos: (j) => j.favorito,
  'nunca-jogados': (j) => !j.ultimaVez && j.segundosJogados === 0,
  completos: estaCompleto
}

export const passaNoFiltro = (jogo: JogoNaTela, filtro: Filtro) =>
  filtro in PASSA ? PASSA[filtro as keyof typeof PASSA](jogo) : jogo.origem === filtro

const COMPARAR: Record<Ordem, (a: JogoNaTela, b: JogoNaTela) => number> = {
  recentes: (a, b) => (b.ultimaVez ?? b.adicionadoEm).localeCompare(a.ultimaVez ?? a.adicionadoEm),
  nome: (a, b) => a.nome.localeCompare(b.nome, localidade(), { numeric: true }),
  tempo: (a, b) => b.segundosJogados - a.segundosJogados
}

export function escolherJogos(jogos: JogoNaTela[], busca: string, filtro: Filtro, ordem: Ordem) {
  const termo = normalizar(busca.trim())
  return jogos
    .filter((j) => passaNoFiltro(j, filtro) && normalizar(j.nome).includes(termo))
    .sort(COMPARAR[ordem])
}

export const jogadosRecentemente = (jogos: JogoNaTela[]) =>
  jogos.filter((j) => j.ultimaVez).sort(COMPARAR.recentes)

export const maisJogados = (jogos: JogoNaTela[]) =>
  jogos.filter((j) => j.segundosJogados > 0).sort(COMPARAR.tempo)

/** Jogos com pelo menos metade das conquistas, do mais perto dos 100% ao mais longe. */
export function pertoDeCompletar(jogos: JogoNaTela[]): JogoNaTela[] {
  const parte = (j: JogoNaTela) => (j.conquistas ? j.conquistas.feitas / j.conquistas.total : 0)
  return jogos.filter((j) => parte(j) >= 0.5 && parte(j) < 1).sort((a, b) => parte(b) - parte(a))
}
