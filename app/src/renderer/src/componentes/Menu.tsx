import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/** Distância mínima entre o quadro e a borda da janela. */
const MARGEM = 8

interface Props {
  nome: string
  icone: ReactNode
  /** Mostra um ponto quando há algo novo para ver. */
  aviso?: boolean
  /** Também abre com o botão direito em qualquer ponto da linha da lista, embaixo do ponteiro. */
  naLinha?: boolean
  /** Esconde o botão, onde o botão direito basta. */
  semBotao?: boolean
  /** O desenho do botão, quando ele não é só um ícone. */
  classe?: string
  /** Abre por cima do botão, no pé da tela. */
  paraCima?: boolean
  /** Continua aberto depois de um clique em um botão de dentro. */
  fica?: boolean
  /** Fica por cima de tudo, para uma lista que rola não cortar o quadro. */
  solto?: boolean
  children: ReactNode
}

/** Botão que abre um quadro embaixo dele. Escolher algo ou clicar fora fecha. */
export function Menu({ nome, icone, aviso = false, naLinha = false, semBotao = false, classe = 'icone', paraCima = false, fica = false, solto = false, children }: Props) {
  const [aberto, setAberto] = useState(false)
  /** Onde o botão direito foi usado. Nulo com o quadro embaixo do botão. */
  const [ponto, setPonto] = useState<{ x: number; y: number } | null>(null)
  const caixa = useRef<HTMLDivElement>(null)
  const quadro = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const linha = naLinha ? caixa.current?.closest('li') : null
    if (!linha) return
    const abrir = (e: MouseEvent) => {
      e.preventDefault()
      setPonto({ x: e.clientX, y: e.clientY })
      setAberto(true)
    }
    linha.addEventListener('contextmenu', abrir)
    return () => linha.removeEventListener('contextmenu', abrir)
  }, [naLinha])

  useLayoutEffect(() => {
    if (!aberto || !quadro.current) return
    if (!ponto) {
      // Na última linha visível, a tela rola até o quadro caber.
      quadro.current.scrollIntoView({ block: 'nearest' })
      return
    }
    const { offsetWidth, offsetHeight, style } = quadro.current
    style.left = `${Math.max(MARGEM, Math.min(ponto.x, innerWidth - offsetWidth - MARGEM))}px`
    style.top = `${Math.max(MARGEM, Math.min(ponto.y, innerHeight - offsetHeight - MARGEM))}px`
  }, [aberto, ponto])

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
    <div className={paraCima ? 'menu para-cima' : 'menu'} ref={caixa}>
      {!semBotao && (
        <button
          type="button"
          className={classe}
          aria-label={nome}
          title={nome}
          aria-expanded={aberto}
          onClick={(e) => {
            const { left, bottom } = e.currentTarget.getBoundingClientRect()
            setPonto(solto ? { x: left, y: bottom + MARGEM } : null)
            setAberto(!aberto)
          }}
        >
          {icone}
          {aviso && <span className="ponto" />}
        </button>
      )}
      {aberto && (
        <div
          ref={quadro}
          // Com outra chave, o lugar de antes não fica para trás.
          key={ponto ? 'ponto' : 'botao'}
          className={ponto ? 'quadro no-ponto' : 'quadro'}
          role="group"
          aria-label={nome}
          onClick={(e) => !fica && (e.target as Element).closest('button') && setAberto(false)}
        >
          {children}
        </div>
      )}
    </div>
  )
}
