import { LoaderCircle } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Resultado } from '../../../compartilhado/api'

interface Props {
  titulo: string
  confirmar: string
  /** Texto do botão que fecha, ou `null` para deixar só o de confirmar. */
  cancelar?: string | null
  /** Impede de confirmar enquanto algo já está em andamento. */
  ocupado?: boolean
  /** Falso quando quem usa o diálogo decide a hora de fechar. */
  fecharAoConfirmar?: boolean
  perigo?: boolean
  aoConfirmar: () => Promise<Resultado>
  aoFechar: () => void
  children: ReactNode
}

export function Dialogo({
  titulo,
  confirmar,
  cancelar = 'Cancelar',
  ocupado = false,
  fecharAoConfirmar = true,
  perigo,
  aoConfirmar,
  aoFechar,
  children
}: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const idTitulo = useId()
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    const dialogo = ref.current
    dialogo?.showModal()
    return () => dialogo?.close()
  }, [])

  const enviar = async (evento: FormEvent) => {
    evento.preventDefault()
    setErro(null)
    setEnviando(true)
    const resultado = await aoConfirmar()
    setEnviando(false)
    if (!resultado.ok) setErro(resultado.erro)
    else if (fecharAoConfirmar) aoFechar()
  }

  // Fora do lugar que o abriu, para não herdar os estilos de uma lista ou de um menu.
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={idTitulo}
      onCancel={(evento) => {
        evento.preventDefault()
        aoFechar()
      }}
    >
      {/* Quem corrige o que digitou não precisa mais do aviso de antes. */}
      <form onSubmit={enviar} onChange={() => setErro(null)}>
        <h2 id={idTitulo}>{titulo}</h2>
        {children}
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <div className="acoes">
          {cancelar !== null && (
            <button type="button" className="secundario" onClick={aoFechar}>
              {cancelar}
            </button>
          )}
          <button type="submit" className={perigo ? 'perigo' : 'principal'} disabled={enviando || ocupado}>
            {enviando && <LoaderCircle aria-hidden size={18} className="roda" />}
            {confirmar}
          </button>
        </div>
      </form>
    </dialog>,
    document.body
  )
}
