import { LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import type { ContaNaTela } from '../../../compartilhado/api'
import { SeloAlpha } from '../componentes/Alpha'
import { BotoesDeLogin } from '../componentes/Entrar'
import { IdiomaNaEntrada } from '../componentes/EscolherIdioma'
import desenho from '../logo.svg?raw'
import { t } from '../../../compartilhado/idioma'

/** A logo, com a luz do Kymera no lugar do branco. */
const QUIMERA = desenho.replace('fill="#fff"', 'fill="url(#luz-da-quimera)"').replace(
  '</desc>',
  `</desc><defs><radialGradient id="luz-da-quimera" gradientUnits="userSpaceOnUse" cx="400" cy="70" r="520">
    <stop offset="0" stop-color="#fff"/><stop offset="0.32" stop-color="#c9fbe3"/>
    <stop offset="0.62" stop-color="#4fbf94"/><stop offset="1" stop-color="#123c33"/>
  </radialGradient></defs>`
)

interface Props {
  /** `null` enquanto a conta salva é lida. */
  conta: ContaNaTela | null
  /** O que não deu certo fora daqui, como a volta do navegador no celular. */
  erro?: string | null
}

/** A única tela de quem não entrou na conta, no computador e no celular. */
export function Entrada({ conta, erro = null }: Props) {
  const [falha, setFalha] = useState<string | null>(null)
  return (
    <div className="entrada">
      <div className="quimera" aria-hidden dangerouslySetInnerHTML={{ __html: QUIMERA }} />
      {conta && (
        <main>
          <p className="nome">
            KYMERA <SeloAlpha />
          </p>
          {conta.abrindo && (
            <>
              <h1>{t('Abrindo a sua biblioteca')}</h1>
              <p role="status" className="abrindo">
                <LoaderCircle aria-hidden size={22} className="roda" />
                {t('Buscando o seu perfil e os seus jogos.')}
              </p>
            </>
          )}
          {conta.entrando ? (
            !conta.abrindo && (
              <>
                <h1>{t('Continue no navegador')}</h1>
                <p role="status">{t('Entre na sua conta pela página que abriu. Depois, volte para cá.')}</p>
                <button type="button" className="secundario" onClick={() => void window.kymera.cancelarEntrada()}>
                  {t('Cancelar')}
                </button>
              </>
            )
          ) : (
            // Só escondido, porque o diálogo do e-mail mostra o que não der certo.
            <div className="formas" hidden={conta.abrindo}>
              <h1>{t('Seus jogos e seus amigos, juntos.')}</h1>
              <p>{t('Entre para abrir a sua biblioteca. Na primeira vez, a conta é criada na hora.')}</p>
              <p>{t('Ao entrar, você confirma que tem 18 anos ou mais.')}</p>
              <BotoesDeLogin
                provedores={conta.provedores}
                humano={conta.humano}
                verbo="Entrar com"
                aoTerminar={(resultado) => setFalha(resultado.ok ? null : resultado.erro)}
              />
              {(falha ?? erro) && (
                <p className="erro" role="alert">
                  {falha ?? erro}
                </p>
              )}
            </div>
          )}
          {!conta.abrindo && !conta.entrando && <IdiomaNaEntrada />}
        </main>
      )}
    </div>
  )
}
