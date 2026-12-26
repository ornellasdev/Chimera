import { ArrowLeft, LoaderCircle, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Resultado } from '../../../compartilhado/api'
import { t } from '../../../compartilhado/idioma'

interface Props {
  titulo: string
  subtitulo?: string
  /** Texto do botão principal, ou `null` para um diálogo que só tem o que vai dentro. */
  confirmar: string | null
  /** Texto do botão que fecha, ou `null` para deixar só o de confirmar. */
  cancelar?: string | null
  /** Impede de confirmar enquanto algo já está em andamento. */
  ocupado?: boolean
  /** Falso quando quem usa o diálogo decide a hora de fechar. */
  fecharAoConfirmar?: boolean
  perigo?: boolean
  /** Mostra uma seta ao lado do título, nos diálogos com mais de um passo. */
  aoVoltar?: () => void
  /** Mostra um X no alto. */
  comX?: boolean
  aoConfirmar?: () => Promise<Resultado>
  aoFechar: () => void
  children: ReactNode
}

export function Dialogo({
  titulo,
  subtitulo,
  confirmar,
  cancelar = t('Cancelar'),
  ocupado = false,
  fecharAoConfirmar = true,
  perigo,
  aoVoltar,
  comX = false,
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
    if (!aoConfirmar || enviando || ocupado) return
    setErro(null)
    setEnviando(true)
    let resultado: Resultado
    try {
      resultado = await aoConfirmar()
    } finally {
      setEnviando(false)
    }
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
        {aoVoltar || comX || subtitulo ? (
          <header className="do-dialogo">
            {aoVoltar && (
              <button type="button" className="icone" aria-label={t('Voltar')} onClick={aoVoltar}>
                <ArrowLeft aria-hidden size={20} />
              </button>
            )}
            <div>
              <h2 id={idTitulo}>{titulo}</h2>
              {subtitulo && <p>{subtitulo}</p>}
            </div>
            {comX && (
              <button type="button" className="icone" aria-label={t('Fechar')} onClick={aoFechar}>
                <X aria-hidden size={22} />
              </button>
            )}
          </header>
        ) : (
          <h2 id={idTitulo}>{titulo}</h2>
        )}
        {children}
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        {confirmar !== null && <div className="acoes">
          {cancelar !== null && (
            <button type="button" className="secundario" onClick={aoFechar}>
              {cancelar}
            </button>
          )}
          <button type="submit" className={perigo ? 'perigo' : 'principal'} disabled={enviando || ocupado}>
            {enviando && <LoaderCircle aria-hidden size={18} className="roda" />}
            {confirmar}
          </button>
        </div>}
      </form>
    </dialog>,
    document.body
  )
}
