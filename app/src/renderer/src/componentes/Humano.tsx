import { useEffect, useRef, useState } from 'react'
import { idioma, t } from '../../../compartilhado/idioma'

/** Tempo para a página aparecer antes de oferecer outra tentativa. */
const DEMORA_MS = 15_000

interface Props {
  /** Endereço no site do Kymera, porque o Turnstile não funciona em uma página do próprio aplicativo. */
  pagina: string
  /** Recebe o que prova que há uma pessoa, ou `null` enquanto não houver prova ou quando ela vence. */
  aoMudar: (token: string | null) => void
}

/** Verificação humana do Cloudflare, no computador e no celular. */
export function Humano({ pagina, aoMudar }: Props) {
  const quadro = useRef<HTMLIFrameElement>(null)
  const [vez, setVez] = useState(0)
  const [situacao, setSituacao] = useState<'abrindo' | 'aberta' | 'demorou'>('abrindo')

  useEffect(() => {
    const receber = ({ source, origin, data }: MessageEvent) => {
      if (source !== quadro.current?.contentWindow || origin !== new URL(pagina).origin) return
      if (data?.kymera !== 'humano') return
      setSituacao('aberta')
      aoMudar(typeof data.token === 'string' ? data.token : null)
    }
    window.addEventListener('message', receber)
    return () => window.removeEventListener('message', receber)
  }, [pagina, aoMudar])

  useEffect(() => {
    if (situacao !== 'abrindo') return
    const espera = setTimeout(() => setSituacao('demorou'), DEMORA_MS)
    return () => clearTimeout(espera)
  }, [situacao, vez])

  return (
    <div className="humano">
      <p id="humano">{t('Confirme que você é uma pessoa')}</p>
      <iframe key={vez} ref={quadro} src={idioma() === 'en' ? `${pagina}&idioma=en` : pagina} title={t('Verificação humana')} aria-describedby="humano" />
      {situacao === 'demorou' && (
        <p role="alert">
          {t('A verificação não apareceu. Confira a internet.')}{' '}
          <button
            type="button"
            className="mais"
            onClick={() => {
              setVez((n) => n + 1)
              setSituacao('abrindo')
            }}
          >
            {t('Tentar de novo')}
          </button>
        </p>
      )}
    </div>
  )
}
