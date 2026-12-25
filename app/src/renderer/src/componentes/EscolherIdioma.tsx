import { idioma, IDIOMAS, t, type Idioma } from '../../../compartilhado/idioma'
import { useVoz } from '../voz/contexto'

const OPCOES = Object.entries(IDIOMAS) as [Idioma, string][]
/** Cada idioma aparece escrito nele mesmo, para quem não entende o que está em uso. */
const LINGUAS: Record<Idioma, string> = { pt: 'pt-BR', en: 'en' }

/** Nas configurações do computador e do celular. */
export function EscolherIdioma() {
  const { estado } = useVoz()
  return (
    <div className="idiomas" role="radiogroup" aria-label={t('Idioma')} aria-describedby="ao-trocar-idioma">
      {OPCOES.map(([id, nome]) => (
        <label key={id} className="com-som" lang={LINGUAS[id]}>
          <input
            type="radio"
            name="idioma"
            checked={id === idioma()}
            disabled={estado.sala !== null}
            onChange={() => void window.kymera.mudarIdioma(id)}
          />
          {nome}
        </label>
      ))}
      <p id="ao-trocar-idioma" className="nota">
        {estado.sala === null
          ? t('O Kymera abre de novo ao trocar. As mensagens das pessoas continuam como foram escritas.')
          : t('Saia da chamada para trocar o idioma.')}
      </p>
    </div>
  )
}

/** Na tela de entrada, antes de haver uma conta. */
export function IdiomaNaEntrada() {
  return (
    <p className="idioma-na-entrada">
      {OPCOES.map(([id, nome]) => (
        <button
          key={id}
          type="button"
          lang={LINGUAS[id]}
          aria-pressed={id === idioma()}
          onClick={() => void window.kymera.mudarIdioma(id)}
        >
          {nome}
        </button>
      ))}
    </p>
  )
}
