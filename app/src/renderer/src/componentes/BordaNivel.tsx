import { useId } from 'react'
import { pontosDaFaixa, type Faixa } from '../nivel'

/** A borda da faixa de nível, usada no selo e em volta da foto do perfil. */
export function BordaNivel({ faixa, traco }: { faixa: Faixa; traco: number }) {
  const id = useId()
  const [cor, outra = cor] = faixa.cores
  const linha = { stroke: `url(#${id})`, strokeLinejoin: 'round' as const }
  return (
    <svg className="borda-nivel" viewBox="-50 -50 100 100" aria-hidden>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="-40" y1="-40" x2="40" y2="40">
        <stop stopColor={cor} />
        <stop offset="1" stopColor={outra} />
      </linearGradient>
      <polygon points={pontosDaFaixa(faixa, 50 - traco)} strokeWidth={traco} {...linha} />
      {faixa.dupla && (
        <polygon points={pontosDaFaixa(faixa, 50 - traco * 3)} strokeWidth={traco / 2} {...linha} />
      )}
    </svg>
  )
}
