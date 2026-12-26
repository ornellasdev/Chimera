import type { CSSProperties } from 'react'
import type { JogoDoRetro, JogoNaTela } from '../../compartilhado/api'
import { contarConquistas } from './jogos'
import { t } from '../../compartilhado/idioma'

const XP_POR_CONQUISTA = 100
const XP_POR_HORA = 50
const XP_DO_PRIMEIRO_NIVEL = 100
const AUMENTO_POR_NIVEL = 8

export const REGRA_DO_NIVEL =
  t('Cada conquista da Steam, do RetroAchievements ou do Kymera vale {porConquista} XP, e cada hora jogada, {porHora} XP. A platina dá mais {porConquista} XP por conquista do jogo. Cada nível pede {aumento} XP a mais que o anterior. A cor e a borda mudam a cada 10 níveis.', { porConquista: XP_POR_CONQUISTA, porHora: XP_POR_HORA, aumento: AUMENTO_POR_NIVEL })

export interface Nivel {
  numero: number
  /** XP já ganho dentro deste nível e o que ele pede para chegar ao próximo. */
  feito: number
  meta: number
}

/** Um amigo pode não mostrar o progresso dentro do nível. */
export type NivelDoPerfil = Pick<Nivel, 'numero'> & Partial<Nivel>

export interface NumerosDoPerfil {
  nivel?: NivelDoPerfil | null
  horas?: number | null
  jogos?: number | null
  conquistas?: number | null
  platinas?: number | null
}

/** O nível 1 pede 100 XP, o 2 pede 108 e assim por diante. Chegar ao 1000 pede 4,1 milhões. */
export function calcularNivel(jogos: JogoNaTela[], retro: JogoDoRetro[]): Nivel {
  const segundos = jogos.reduce((soma, j) => soma + j.segundosJogados, 0)
  const { feitas, comPlatina } = contarConquistas(jogos, retro)
  // A platina repete o XP das conquistas: um jogo com 32 dá 3.200 de bônus.
  let resto = Math.floor(segundos / 3600) * XP_POR_HORA + (feitas + comPlatina) * XP_POR_CONQUISTA
  let numero = 1
  let meta = XP_DO_PRIMEIRO_NIVEL
  while (resto >= meta) {
    resto -= meta
    meta += AUMENTO_POR_NIVEL
    numero++
  }
  return { numero, feito: resto, meta }
}

export interface Faixa {
  /** Duas cores fazem um degradê. */
  cores: [string, string?]
  lados: number
  /** Até onde a borda entra entre as pontas, de 0 a 1. Sem isso, é um polígono comum. */
  entrada?: number
  dupla?: boolean
  pontas?: 'bola' | 'losango'
  /** Um círculo em volta da borda. */
  anel?: boolean
  /** A mesma forma de novo, girada, por trás. */
  cruzada?: boolean
}

/** Uma para cada dezena. Elas se repetem a cada centena, com outras cores e outro enfeite. */
const DEZENAS: Faixa[] = [
  { cores: ['#7bf3bb'], lados: 6 },
  { cores: ['#5cc4ff'], lados: 6, dupla: true },
  { cores: ['#8294ff'], lados: 8 },
  { cores: ['#bd8bff'], lados: 8, dupla: true },
  { cores: ['#ff86d3'], lados: 6, entrada: 0.84 },
  { cores: ['#ff6b70'], lados: 6, entrada: 0.84, dupla: true },
  { cores: ['#ff9d47'], lados: 8, entrada: 0.84 },
  { cores: ['#ffd75e'], lados: 8, entrada: 0.84, dupla: true },
  { cores: ['#5cf0ff', '#8f7bff'], lados: 12, entrada: 0.88 },
  { cores: ['#ff6fc4', '#ffb347'], lados: 12, entrada: 0.88, dupla: true }
]

const ENFEITES: Pick<Faixa, 'pontas' | 'anel' | 'cruzada'>[] = [
  {},
  { pontas: 'bola' },
  { pontas: 'losango' },
  { anel: true },
  { anel: true, pontas: 'bola' },
  { anel: true, pontas: 'losango' },
  { cruzada: true },
  { cruzada: true, pontas: 'bola' },
  { cruzada: true, pontas: 'losango' },
  { cruzada: true, anel: true, pontas: 'losango' }
]

/** Uma faixa a cada 10 níveis. A última vale do 1000 em diante. */
export const FAIXAS: Faixa[] = [
  ...ENFEITES.flatMap((enfeite, centena) =>
    DEZENAS.map((faixa, dezena): Faixa => {
      if (centena === 0) return faixa
      const outra = DEZENAS[(dezena + centena) % DEZENAS.length]!
      return { ...faixa, ...enfeite, cores: [faixa.cores[0], outra.cores[0]] }
    })
  ),
  {
    cores: ['#fff0b0', '#ff5f8f'],
    lados: 16,
    entrada: 0.88,
    dupla: true,
    cruzada: true,
    anel: true,
    pontas: 'losango'
  }
]

export function faixaDoNivel(numero: number): Faixa {
  return FAIXAS[Math.min(Math.floor(numero / 10), FAIXAS.length - 1)]!
}

/** As cores da faixa para o CSS. */
export function coresDaFaixa({ cores: [cor, outra = cor] }: Faixa): CSSProperties {
  return { '--nivel': cor, '--nivel-2': outra } as CSSProperties
}

/** Raio do maior círculo que cabe na forma, quando as pontas têm raio 1. */
export function raioInterno({ lados, entrada }: Faixa): number {
  return entrada ?? Math.cos(Math.PI / lados)
}

export type Ponto = [x: number, y: number]

/** Pontos da forma em volta de (0, 0). Cruzada, ela gira até as pontas caírem entre as da outra. */
export function pontosDaFaixa({ lados, entrada }: Faixa, raio: number, cruzada = false): Ponto[] {
  const total = entrada ? lados * 2 : lados
  // O octógono fica apoiado em um lado, como uma placa.
  const giro = (!entrada && lados === 8 ? Math.PI / 8 : 0) + (cruzada ? Math.PI / lados : 0)
  return Array.from({ length: total }, (_, i) => {
    const angulo = (i * 2 * Math.PI) / total - Math.PI / 2 + giro
    const r = entrada && i % 2 ? raio * entrada : raio
    return [r * Math.cos(angulo), r * Math.sin(angulo)]
  })
}
