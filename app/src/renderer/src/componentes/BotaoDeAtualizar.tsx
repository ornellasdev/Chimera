import { Download, LoaderCircle } from 'lucide-react'
import type { CSSProperties } from 'react'
import { t } from '../../../compartilhado/idioma'
import { useAtualizar } from '../atualizar'

/** Aparece só com uma versão nova. Um clique baixa e instala. */
export function BotaoDeAtualizar() {
  const atualizar = useAtualizar()
  if (!atualizar) return null
  const { estado, versao, progresso } = atualizar.atualizacao
  const baixando = estado === 'baixando'
  const instalando = estado === 'instalando'
  const nome = baixando
    ? t('Baixando… {progresso}%', { progresso })
    : instalando
      ? t('Instalando…')
      : estado === 'pronta'
        ? t('Instalar o Kymera {versao}', { versao })
        : t('Atualizar o Kymera para {versao}', { versao })
  return (
    <button
      type="button"
      className="principal atualizar-o-kymera"
      aria-label={nome}
      title={nome}
      disabled={baixando || instalando}
      style={baixando ? ({ '--baixado': `${progresso}%` } as CSSProperties) : undefined}
      onClick={() => void atualizar.atualizar()}
    >
      {instalando ? <LoaderCircle aria-hidden size={18} className="roda" /> : <Download aria-hidden size={18} />}
      <span>{baixando ? `${progresso}%` : estado === 'disponivel' ? t('Atualizar|versão') : t('Instalar')}</span>
    </button>
  )
}
