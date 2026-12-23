import type { JogoNaTela } from '../../compartilhado/api'
import { estaCompleto } from './jogos'

const XP_POR_CONQUISTA = 10
const XP_POR_PLATINA = 250
const XP_POR_HORA = 1

export const REGRA_DO_NIVEL =
  `Cada conquista vale ${XP_POR_CONQUISTA} XP, cada jogo 100% completo, ${XP_POR_PLATINA} XP, ` +
  `e cada hora jogada, ${XP_POR_HORA} XP.`

export interface Nivel {
  numero: number
  /** XP já ganho dentro deste nível e o que ele pede para chegar ao próximo. */
  feito: number
  meta: number
}

/** O nível 1 pede 100 XP, o 2 pede 200 e assim por diante. */
export function calcularNivel(jogos: JogoNaTela[]): Nivel {
  const segundos = jogos.reduce((soma, j) => soma + j.segundosJogados, 0)
  let resto = Math.floor(segundos / 3600) * XP_POR_HORA
  for (const jogo of jogos) {
    resto += (jogo.conquistas?.feitas ?? 0) * XP_POR_CONQUISTA
    if (estaCompleto(jogo)) resto += XP_POR_PLATINA
  }
  let numero = 1
  while (resto >= numero * 100) {
    resto -= numero * 100
    numero++
  }
  return { numero, feito: resto, meta: numero * 100 }
}
