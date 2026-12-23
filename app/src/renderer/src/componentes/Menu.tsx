import { useEffect, useRef, useState, type ReactNode } from 'react'

interface Props {
  nome: string
  icone: ReactNode
  /** Mostra um ponto quando há algo novo para ver. */
  aviso?: boolean
  children: ReactNode
}

/** Botão que abre um quadro embaixo dele. Escolher algo ou clicar fora fecha. */
export function Menu({ nome, icone, aviso = false, children }: Props) {
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!aberto) return
    const fora = (e: PointerEvent) => {
      if (!caixa.current?.contains(e.target as Node)) setAberto(false)
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // A página do jogo também fecha com esta tecla.
      e.stopImmediatePropagation()
      setAberto(false)
      caixa.current?.querySelector('button')?.focus()
    }
    window.addEventListener('pointerdown', fora)
    window.addEventListener('keydown', tecla, true)
    return () => {
      window.removeEventListener('pointerdown', fora)
      window.removeEventListener('keydown', tecla, true)
    }
  }, [aberto])

  return (
    <div className="menu" ref={caixa}>
      <button
        type="button"
        className="icone"
        aria-label={nome}
        title={nome}
        aria-expanded={aberto}
        onClick={() => setAberto(!aberto)}
      >
        {icone}
        {aviso && <span className="ponto" />}
      </button>
      {aberto && (
        <div className="quadro" onClick={(e) => (e.target as Element).closest('button') && setAberto(false)}>
          {children}
        </div>
      )}
    </div>
  )
}
