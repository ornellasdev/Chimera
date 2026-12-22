import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Resultado } from '../../../compartilhado/api'

interface Props {
  titulo: string
  confirmar: string
  perigo?: boolean
  aoConfirmar: () => Promise<Resultado>
  aoFechar: () => void
  children: ReactNode
}

export function Dialogo({ titulo, confirmar, perigo, aoConfirmar, aoFechar, children }: Props) {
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
    setEnviando(true)
    const resultado = await aoConfirmar()
    setEnviando(false)
    if (resultado.ok) aoFechar()
    else setErro(resultado.erro)
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={idTitulo}
      onCancel={(evento) => {
        evento.preventDefault()
        aoFechar()
      }}
    >
      <form onSubmit={enviar}>
        <h2 id={idTitulo}>{titulo}</h2>
        {children}
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <div className="acoes">
          <button type="button" className="secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" className={perigo ? 'perigo' : 'principal'} disabled={enviando}>
            {confirmar}
          </button>
        </div>
      </form>
    </dialog>
  )
}
