import type { LugarFora, OfertaNaTela, PaginaNaTela, PrecoNaTela } from '../../compartilhado/api'
import { t } from '../../compartilhado/idioma'

export interface Oferta {
  loja: string
  plataforma: string
  preco: PrecoNaTela
  moeda: string
  lugar: LugarFora
  /** A mais barata de duas ou mais em reais. */
  melhor: boolean
}

/** A Steam junto das outras lojas, da mais barata para a mais cara. As de outra moeda ficam no fim. */
export function compararOfertas(pagina: PaginaNaTela, outras: OfertaNaTela[]): Oferta[] {
  const { appId, edicoes } = pagina
  const ofertas: Omit<Oferta, 'melhor'>[] = outras.map(({ loja, moeda, endereco, ...preco }) => ({
    loja,
    plataforma: t('Lojas oficiais'),
    preco,
    moeda,
    lugar: { tipo: 'oferta', endereco }
  }))
  if (edicoes[0]) {
    // Vem antes, para ficar na frente quando o menor preço é o dela mesma.
    ofertas.unshift({ loja: 'Steam', plataforma: 'PC', preco: edicoes[0].preco, moeda: 'BRL', lugar: { tipo: 'steam', appId } })
  }
  ofertas.sort(
    (a, b) => Number(a.moeda !== 'BRL') - Number(b.moeda !== 'BRL') || a.preco.centavos - b.preco.centavos
  )
  const temMelhor = ofertas.filter((o) => o.moeda === 'BRL').length > 1
  return ofertas.map((o, i) => ({ ...o, melhor: temMelhor && i === 0 }))
}
