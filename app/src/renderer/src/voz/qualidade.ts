import { t } from '../../../compartilhado/idioma'
/** Um limite para a imagem. Nulo é o que a tela, ou a internet, permitir. */
export interface Qualidade {
  /** O lado menor da imagem, em pontos: 1080 é o “1080p”, também em um celular em pé. */
  altura: number | null
  /** Quadros por segundo. */
  quadros: number | null
}

export interface QualidadeFixa extends Qualidade {
  altura: number
  quadros: number
}

/** O que está segurando a qualidade de quem transmite. */
export type Limite = 'internet' | 'aparelho'

export const SEM_LIMITE: Qualidade = { altura: null, quadros: null }

/**
 * O que dá para escolher ao transmitir a tela, da menor para a maior. Cada opção a mais gasta mais internet, e uma
 * parte dela passa pelo relé. Para liberar 1080p, basta pôr `{ altura: 1080, quadros: 60 }` no fim.
 */
export const LIBERADAS: readonly [QualidadeFixa, ...QualidadeFixa[]] = [{ altura: 720, quadros: 60 }]
const MAIOR = LIBERADAS.at(-1)!

export const QUADROS = [60, 30, 15]
/** O que quem assiste pode escolher, para cada pessoa. */
export const ALTURAS_DE_QUEM_VE = [1080, 720, 480, 360].filter((altura) => altura <= MAIOR.altura)

const CHAVE = 'qualidade-da-tela'
export const DA_CAMERA: Qualidade = { altura: 720, quadros: 30 }

/** Cada pessoa recebe a sua cópia da imagem, então todas juntas dividem este limite. */
const JUNTAS = { tela: 12_000_000, camera: 4_000_000 }
/** Bits por segundo a 30 quadros, do maior para o menor. */
const TAXAS_POR_ALTURA = [
  [1080, 5_000_000],
  [720, 3_000_000],
  [480, 1_500_000],
  [0, 800_000]
] as const

/** Lê um limite que veio de fora, do outro aparelho ou de uma versão antiga. */
export function lerQualidade(valor: unknown): Qualidade {
  const { altura, quadros } = (valor ?? {}) as Record<keyof Qualidade, unknown>
  const entre = (n: unknown, menor: number, maior: number) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.min(maior, Math.max(menor, Math.round(n))) : null
  return { altura: entre(altura, 144, 4320), quadros: entre(quadros, 5, 240) }
}

export const mesmaQualidade = (a: Qualidade, b: Qualidade) => a.altura === b.altura && a.quadros === b.quadros

/** A qualidade que a pessoa usou da última vez que transmitiu neste aparelho, se ela ainda for uma das liberadas. */
export function qualidadeEscolhida(): QualidadeFixa {
  try {
    const salva = lerQualidade(JSON.parse(localStorage.getItem(CHAVE) ?? 'null'))
    return LIBERADAS.find((q) => mesmaQualidade(q, salva)) ?? LIBERADAS[0]
  } catch {
    return LIBERADAS[0]
  }
}
export const guardarQualidade = (qualidade: Qualidade) => localStorage.setItem(CHAVE, JSON.stringify(qualidade))

const menor = (a: number | null, b: number | null) => (a === null || b === null ? (a ?? b) : Math.min(a, b))

/** O que quem assiste pede. Uma versão antiga transmitiria com mais do que o liberado, se pudesse. */
export const ateOLiberado = ({ altura, quadros }: Qualidade): QualidadeFixa => ({
  altura: Math.min(altura ?? Infinity, MAIOR.altura),
  quadros: Math.min(quadros ?? Infinity, MAIOR.quadros)
})

export function taxaDaImagem({ altura, quadros }: Qualidade, quantosVeem: number, de: keyof typeof JUNTAS = 'tela'): number {
  // Ao manter a forma da tela, o navegador entrega 478 linhas no lugar de 480.
  const base = TAXAS_POR_ALTURA.find(([de]) => (altura ?? Infinity) >= de * 0.95)![1]
  const taxa = base * ((quadros ?? 30) > 30 ? 1.5 : (quadros ?? 30) > 15 ? 1 : 0.6)
  // Um rosto muda pouco de um quadro para o outro, e fica bom com a metade.
  return Math.round(Math.min(de === 'camera' ? taxa / 2 : taxa, JUNTAS[de] / Math.max(quantosVeem, 1)))
}

interface Envio {
  /** O que quem transmite escolheu e o que quem assiste pediu. Vale o menor. */
  minha: Qualidade
  pedida: Qualidade
  /** O lado menor da imagem capturada, se já for conhecido. */
  fonte: number | null
  quantosVeem: number
  de?: keyof typeof JUNTAS
}

/** Os limites do WebRTC para a cópia de uma pessoa. */
export function limitesDoEnvio({ minha, pedida, fonte, quantosVeem, de }: Envio) {
  const altura = menor(minha.altura, pedida.altura)
  const quadros = menor(minha.quadros, pedida.quadros)
  return {
    maxBitrate: taxaDaImagem({ altura: menor(altura, fonte), quadros }, quantosVeem, de),
    maxFramerate: quadros ?? 60,
    scaleResolutionDownBy: altura && fonte ? Math.max(1, fonte / altura) : 1
  }
}

/** O que pedir ao navegador ao capturar a tela. */
export const pedidoDeCaptura = ({ altura, quadros }: Qualidade) => ({
  frameRate: { max: quadros ?? 60 },
  // Os dois lados, para uma tela mais larga que o comum não perder altura.
  width: { max: 7680 },
  height: { max: altura ?? 4320 }
})

export const nomeDaQualidade = ({ altura, quadros }: QualidadeFixa) => t('{altura}p {quadros} FPS', { altura, quadros })
