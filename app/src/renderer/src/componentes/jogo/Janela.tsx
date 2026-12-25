import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../../../../compartilhado/idioma'

interface Props {
  titulo: string
  aoFechar: () => void
  aoTeclar?: (tecla: string) => void
  children: ReactNode
}

/** Janela grande, para ver uma imagem ou um vídeo. */
export function Janela({ titulo, aoFechar, aoTeclar, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const janela = ref.current
    janela?.showModal()
    return () => janela?.close()
  }, [])
  return createPortal(
    <dialog
      ref={ref}
      className="janela-de-midia"
      aria-label={titulo}
      onKeyDown={(e) => aoTeclar?.(e.key)}
      // Um clique fora da imagem também fecha.
      onClick={(e) => e.target === e.currentTarget && aoFechar()}
      onCancel={(e) => {
        e.preventDefault()
        aoFechar()
      }}
    >
      <header>
        <strong>{titulo}</strong>
        <button type="button" className="icone" aria-label={t('Fechar')} onClick={aoFechar}>
          <X aria-hidden size={22} />
        </button>
      </header>
      {children}
    </dialog>,
    document.body
  )
}
