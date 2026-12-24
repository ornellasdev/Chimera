import { useId } from 'react'
import { pontosDaFaixa, type Faixa, type Ponto } from '../nivel'

const escrever = (pontos: Ponto[]) => pontos.map((p) => p.map((n) => n.toFixed(2)).join()).join(' ')

/** Um losango que aponta para fora do centro. */
function losango([x, y]: Ponto, tamanho: number): Ponto[] {
  const distancia = Math.hypot(x, y)
  const [dx, dy] = [(x / distancia) * tamanho, (y / distancia) * tamanho]
  return [
    [x + dx, y + dy],
    [x - dy * 0.65, y + dx * 0.65],
    [x - dx, y - dy],
    [x + dy * 0.65, y - dx * 0.65]
  ]
}

/** A borda da faixa de nível, usada no selo e em volta da foto do perfil. */
export function BordaNivel({ faixa, traco }: { faixa: Faixa; traco: number }) {
  const id = useId()
  const cor = `url(#${id})`
  const raio = 50 - traco
  const forma = (r: number, cruzada = false) => escrever(pontosDaFaixa(faixa, r, cruzada))
  const pontas = pontosDaFaixa(faixa, raio).filter((_, i) => !faixa.entrada || i % 2 === 0)
  const bola = traco * 1.3
  return (
    <svg className="borda-nivel" viewBox="-50 -50 100 100" aria-hidden stroke={cor} strokeLinejoin="round">
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="-36" y1="-36" x2="36" y2="36">
        <stop stopColor={faixa.cores[0]} />
        <stop offset="1" stopColor={faixa.cores[1] ?? faixa.cores[0]} />
      </linearGradient>
      {faixa.anel && <circle r={raio + traco * 1.4} strokeWidth={traco / 2} />}
      {faixa.cruzada && <polygon points={forma(raio, true)} strokeWidth={traco / 2} />}
      <polygon points={forma(raio)} strokeWidth={traco} />
      {faixa.dupla && <polygon points={forma(raio - traco * 2)} strokeWidth={traco / 2} />}
      <g fill={cor} stroke="none">
        {faixa.pontas === 'bola' && pontas.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={bola} />)}
        {faixa.pontas === 'losango' &&
          pontas.map((p, i) => <polygon key={i} points={escrever(losango(p, traco * 2.4))} />)}
      </g>
    </svg>
  )
}
