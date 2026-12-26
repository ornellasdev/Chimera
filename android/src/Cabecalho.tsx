import { ArrowLeft, RefreshCw } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { t } from '@app/compartilhado/idioma'
import { BotaoDeAtualizar } from '@app/renderer/src/componentes/BotaoDeAtualizar'

interface Props {
  titulo: string
  detalhe?: string
  aoVoltar?: () => void
  aoAtualizar?: () => Promise<void>
  children?: ReactNode
}

/** Título grande no alto, como nos aplicativos da Samsung, que rola junto com a tela. */
export function Cabecalho({ titulo, detalhe, aoVoltar, aoAtualizar, children }: Props) {
  const [atualizando, setAtualizando] = useState(false)
  const atualizar = async () => {
    setAtualizando(true)
    await aoAtualizar?.()
    setAtualizando(false)
  }
  return (
    <>
    {/* Só nas telas principais, em uma linha própria, para não apertar o título. */}
    {!aoVoltar && <BotaoDeAtualizar />}
    <header className="cabecalho">
      {aoVoltar && (
        <button type="button" className="icone" aria-label={t('Voltar')} onClick={aoVoltar}>
          <ArrowLeft aria-hidden size={24} />
        </button>
      )}
      <div>
        <h1>{titulo}</h1>
        {detalhe && <p>{detalhe}</p>}
      </div>
      {children}
      {aoAtualizar && (
        <button
          type="button"
          className={atualizando ? 'icone girando' : 'icone'}
          aria-label={t('Atualizar')}
          disabled={atualizando}
          onClick={atualizar}
        >
          <RefreshCw aria-hidden size={22} />
        </button>
      )}
    </header>
    </>
  )
}
