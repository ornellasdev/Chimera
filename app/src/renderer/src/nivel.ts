import type { JogoNaTela } from '../../compartilhado/api'
import { estaCompleto } from './jogos'

const XP_POR_CONQUISTA = 100
const XP_POR_HORA = 50

export const REGRA_DO_NIVEL =
  `Cada conquista vale ${XP_POR_CONQUISTA} XP, e cada hora jogada, ${XP_POR_HORA} XP. ` +
  `A platina dá mais ${XP_POR_CONQUISTA} XP por conquista do jogo. ` +
  'A cor e a borda mudam a cada 10 níveis.'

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
    const xp = (jogo.conquistas?.feitas ?? 0) * XP_POR_CONQUISTA
    // A platina repete o XP das conquistas: um jogo com 32 dá 3.200 de bônus.
    resto += estaCompleto(jogo) ? xp * 2 : xp
  }
  let numero = 1
  while (resto >= numero * 100) {
    resto -= numero * 100
    numero++
  }
  return { numero, feito: resto, meta: numero * 100 }
}

export interface Faixa {
  /** Duas cores fazem um degradê. */
  cores: [string, string?]
  lados: number
  /** Até onde a borda entra entre as pontas, de 0 a 1. Sem isso, é um polígono comum. */
  entrada?: number
  dupla?: boolean
}

/** Uma faixa a cada 10 níveis. A última vale do 100 em diante. */
export const FAIXAS: Faixa[] = [
  { cores: ['#7bf3bb'], lados: 6 },
  { cores: ['#5cc4ff'], lados: 6, dupla: true },
  { cores: ['#8294ff'], lados: 8 },
  { cores: ['#bd8bff'], lados: 8, dupla: true },
  { cores: ['#ff86d3'], lados: 6, entrada: 0.84 },
  { cores: ['#ff6b70'], lados: 6, entrada: 0.84, dupla: true },
  { cores: ['#ff9d47'], lados: 8, entrada: 0.84 },
  { cores: ['#ffd75e'], lados: 8, entrada: 0.84, dupla: true },
  { cores: ['#5cf0ff', '#8f7bff'], lados: 12, entrada: 0.88 },
  { cores: ['#ff6fc4', '#ffb347'], lados: 12, entrada: 0.88, dupla: true },
  { cores: ['#fff0b0', '#ff5f8f'], lados: 16, entrada: 0.88, dupla: true }
]

export function faixaDoNivel(numero: number): Faixa {
  return FAIXAS[Math.min(Math.floor(numero / 10), FAIXAS.length - 1)]!
}

/** Raio do maior círculo que cabe na forma, quando as pontas têm raio 1. */
export function raioInterno({ lados, entrada }: Faixa): number {
  return entrada ?? Math.cos(Math.PI / lados)
}

/** Pontos da forma em volta de (0, 0), para um `polygon` de SVG. */
export function pontosDaFaixa({ lados, entrada }: Faixa, raio: number): string {
  const total = entrada ? lados * 2 : lados
  // O octógono fica apoiado em um lado, como uma placa.
  const giro = !entrada && lados === 8 ? Math.PI / 8 : 0
  return Array.from({ length: total }, (_, i) => {
    const angulo = (i * 2 * Math.PI) / total - Math.PI / 2 + giro
    const r = entrada && i % 2 ? raio * entrada : raio
    return `${(r * Math.cos(angulo)).toFixed(2)},${(r * Math.sin(angulo)).toFixed(2)}`
  }).join(' ')
}
