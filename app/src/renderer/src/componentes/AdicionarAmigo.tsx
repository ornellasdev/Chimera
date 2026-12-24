import { Copy } from 'lucide-react'
import { useState } from 'react'
import { Dialogo } from './Dialogo'

/** Mostra o código em duas partes, mais fácil de ler e de ditar. */
const separar = (codigo: string) => `${codigo.slice(0, 4)}-${codigo.slice(4)}`

export function AdicionarAmigo({ codigo, aoFechar }: { codigo: string; aoFechar: () => void }) {
  const [digitado, setDigitado] = useState('')
  const [aviso, setAviso] = useState('')

  const copiar = async () => {
    await window.kymera.copiarCodigo()
    setAviso('Código copiado.')
  }
  const trocar = async () => {
    const resultado = await window.kymera.trocarCodigo()
    setAviso(resultado.ok ? 'Código trocado. O antigo não vale mais.' : resultado.erro)
  }

  return (
    <Dialogo
      titulo="Adicionar amigo"
      confirmar="Enviar pedido"
      aoConfirmar={() => window.kymera.adicionarAmigo(digitado)}
      aoFechar={aoFechar}
    >
      <label className="campo">
        Código do seu amigo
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
          <p>Ou passe o seu código:</p>
          <output aria-label="Seu código">{separar(codigo)}</output>
          <button type="button" className="secundario" onClick={copiar}>
            <Copy aria-hidden size={16} />
            Copiar
          </button>
          <button type="button" className="mais" onClick={trocar}>
            Trocar código
          </button>
          <p role="status">{aviso}</p>
        </div>
      )}
    </Dialogo>
  )
}
