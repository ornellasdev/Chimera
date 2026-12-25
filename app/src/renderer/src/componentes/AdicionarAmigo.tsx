import { Copy } from 'lucide-react'
import { useState } from 'react'
import { Dialogo } from './Dialogo'
import { t } from '../../../compartilhado/idioma'

/** Mostra o código em duas partes, mais fácil de ler e de ditar. */
const separar = (codigo: string) => `${codigo.slice(0, 4)}-${codigo.slice(4)}`

export function AdicionarAmigo({ codigo, aoFechar }: { codigo: string; aoFechar: () => void }) {
  const [digitado, setDigitado] = useState('')
  const [aviso, setAviso] = useState('')

  const copiar = async () => {
    await window.kymera.copiarCodigo()
    setAviso(t('Código copiado.'))
  }
  const trocar = async () => {
    const resultado = await window.kymera.trocarCodigo()
    setAviso(resultado.ok ? t('Código trocado. O antigo não vale mais.') : resultado.erro)
  }

  return (
    <Dialogo
      titulo={t('Adicionar amigo')}
      confirmar={t('Enviar pedido')}
      aoConfirmar={() => window.kymera.adicionarAmigo(digitado)}
      aoFechar={aoFechar}
    >
      <label className="campo">
        {t('Código do seu amigo')}
        <input
          value={digitado}
          placeholder="ABCD-2345"
          maxLength={20}
          required
          autoFocus
          spellCheck={false}
          onChange={(e) => setDigitado(e.target.value.toUpperCase())}
        />
      </label>
      {codigo && (
        <div className="meu-codigo">
          <p>{t('Ou passe o seu código:')}</p>
          <output aria-label={t('Seu código')}>{separar(codigo)}</output>
          <button type="button" className="secundario" onClick={copiar}>
            <Copy aria-hidden size={16} />
            {t('Copiar')}
          </button>
          <button type="button" className="mais" onClick={trocar}>
            {t('Trocar código')}
          </button>
          <p role="status">{aviso}</p>
        </div>
      )}
    </Dialogo>
  )
}
