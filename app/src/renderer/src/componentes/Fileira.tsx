import { ArrowRight } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { CartaoSimples } from './CartaoSimples'

/** Largura mínima do cartão e espaço entre eles, iguais aos de `.grade` no estilo. */
const LARGURA = 158
const ESPACO = 18

interface Props {
  titulo: string
  jogos: JogoNaTela[]
  /** O que o botão ao lado do título abre. */
  mais?: { nome: string; abrir: () => void }
  /** O que aparece embaixo da capa. */
  legenda?: 'horas' | 'conquistas'
  /** Quantas capas mostrar. Sem isto, quantas couberem. */
  colunas?: number
  aoAbrir: (id: string) => void
  aoFalhar: (erro: string) => void
}

/** Uma linha de capas. As que não cabem na largura da janela ficam de fora. */
export function Fileira({ titulo, jogos, mais, legenda = 'horas', colunas, aoAbrir, aoFalhar }: Props) {
  const lista = useRef<HTMLUListElement>(null)
  const [cabem, setCabem] = useState(0)
  const vazia = jogos.length === 0

  useLayoutEffect(() => {
    if (!lista.current) return
    const medir = (largura: number) => {
      // Uma tela escondida mede zero e continua como estava.
      if (largura > 0) setCabem(Math.floor((largura + ESPACO) / (LARGURA + ESPACO)))
    }
    medir(lista.current.clientWidth)
    const observador = new ResizeObserver(([medida]) => medir(medida!.contentRect.width))
    observador.observe(lista.current)
    return () => observador.disconnect()
  }, [vazia])

  if (vazia) return null
  return (
    <section className="fileira" aria-label={titulo}>
      <header>
        <h2>{titulo}</h2>
        {mais && (
          <button type="button" className="mais" onClick={mais.abrir}>
            {mais.nome}
            <ArrowRight aria-hidden size={16} />
          </button>
        )}
      </header>
      <ul
        className="grade"
        ref={lista}
        style={colunas ? { gridTemplateColumns: `repeat(${colunas}, 1fr)` } : undefined}
      >
        {jogos.slice(0, colunas ?? cabem).map((jogo) => (
          <CartaoSimples key={jogo.id} jogo={jogo} legenda={legenda} aoAbrir={aoAbrir} aoFalhar={aoFalhar} />
        ))}
      </ul>
    </section>
  )
}
