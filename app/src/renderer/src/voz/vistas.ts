import type { PessoaNaVoz } from '../../../compartilhado/api'
import { SEM_LIMITE, type Qualidade } from './qualidade'

/** O que a sala mostra: as pessoas, uma transmissão grande ou todas as transmissões. */
export type Modo = 'sala' | 'destaque' | 'multiview'

export interface Vista {
  modo: Modo
  /** De quem é a transmissão grande. No Multiview, nulo deixa todas do mesmo tamanho. */
  destaque: string | null
  /** Transmissões que chegam a este aparelho. */
  vendo: ReadonlySet<string>
  /** As que chegam com o som desligado. */
  semSom: ReadonlySet<string>
}

export const SEM_VISTA: Vista = { modo: 'sala', destaque: null, vendo: new Set(), semSom: new Set() }

type Presente = Pick<PessoaNaVoz, 'id' | 'eu' | 'tela'>

/** Quem está transmitindo, com a própria pessoa por último. */
export function quemTransmite<P extends Presente>(pessoas: P[]): P[] {
  const todas = pessoas.filter((p) => p.tela)
  return [...todas.filter((p) => !p.eu), ...todas.filter((p) => p.eu)]
}

/**
 * A vista depois de um pedido da pessoa, ou de alguém começar ou parar de transmitir. Só uma transmissão
 * toca por vez, a do destaque, até a pessoa ligar o som de outra.
 */
export function mudarVista(antes: Vista, pessoas: Presente[], pedido: Partial<Pick<Vista, 'modo' | 'destaque'>> = {}): Vista {
  const ids = quemTransmite(pessoas).map((p) => p.id)
  const outras = quemTransmite(pessoas).filter((p) => !p.eu).map((p) => p.id)
  let { modo, destaque } = { ...antes, ...pedido }
  const parou = destaque !== null && !ids.includes(destaque)
  if (parou) destaque = null
  // Acabou o que ver, e a pessoa volta para a sala. Se foi ela que pediu, a tela explica que não há nada.
  if (ids.length === 0 && pedido.modo === undefined && (parou || antes.vendo.size > 0)) modo = 'sala'
  const entrou = modo !== antes.modo && pedido.destaque === undefined
  if (modo === 'destaque' || (modo === 'multiview' && (parou || entrou))) destaque ??= ids[0] ?? null

  const vendo = new Set(modo === 'sala' ? [] : modo === 'destaque' ? outras.filter((id) => id === destaque) : outras)
  const trocou = destaque !== null && destaque !== antes.destaque
  const semSom = new Set(
    [...vendo].filter((id) => {
      if (id === destaque && (trocou || !antes.vendo.has(id))) return false
      if (trocou) return true
      return antes.vendo.has(id) ? antes.semSom.has(id) : vendo.size > 1
    })
  )
  return { modo, destaque, vendo, semSom }
}

/** O que pedir a quem transmite, enquanto a pessoa não escolhe. As imagens pequenas não precisam de tantos pontos. */
export function qualidadeNaVista({ modo, destaque, vendo }: Vista, id: string): Qualidade {
  if (modo !== 'multiview' || id === destaque || vendo.size < 2) return SEM_LIMITE
  return { altura: destaque ? 480 : 720, quadros: 30 }
}

/** Quanto mais câmeras na tela, menor cada uma. */
export const qualidadeDasCameras = (quantas: number): Qualidade => ({
  altura: quantas <= 1 ? 720 : quantas <= 4 ? 480 : 360,
  quadros: 30
})
