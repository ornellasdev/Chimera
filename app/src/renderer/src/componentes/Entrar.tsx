import { LogIn, Mail } from 'lucide-react'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { siEpicgames, siSteam } from 'simple-icons'
import type { Provedor, ResultadoLogin } from '../../../compartilhado/api'
import { Dialogo } from './Dialogo'
import { Humano } from './Humano'
import { Vazio } from './Vazio'
import { t } from '../../../compartilhado/idioma'

const DESENHOS = { steam: siSteam, epic: siEpicgames }

/** O Google pede a marca nas cores dele: https://developers.google.com/identity/branding-guidelines */
const GOOGLE = [
  ['#EA4335', 'M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z'],
  ['#4285F4', 'M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z'],
  ['#FBBC05', 'M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z'],
  ['#34A853', 'M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z']
] as const

export function IconeLogin({ provedor }: { provedor: Provedor }) {
  if (provedor === 'email') return <Mail aria-hidden size={18} />
  if (provedor === 'google') {
    return (
      <svg aria-hidden width={18} height={18} viewBox="0 0 48 48">
        {GOOGLE.map(([cor, desenho]) => (
          <path key={cor} fill={cor} d={desenho} />
        ))}
      </svg>
    )
  }
  return (
    <svg aria-hidden width={18} height={18} viewBox="0 0 24 24" fill="currentColor">
      <path d={DESENHOS[provedor].path} />
    </svg>
  )
}

/** O que mostrar enquanto a pessoa entra pelo navegador. */
export function NoNavegador() {
  return (
    <Vazio icone={LogIn} titulo={t('Continue no navegador')} texto={t('Entre na sua conta pela página que abriu.')}>
      <div className="acoes">
        <button type="button" className="secundario" onClick={() => void window.kymera.cancelarEntrada()}>
          {t('Cancelar')}
        </button>
      </div>
    </Vazio>
  )
}

/** O texto de cada botão. O português põe um artigo antes do nome de cada lugar. */
const ROTULOS: Record<Provedor, Record<Props['verbo'], string>> = {
  steam: { 'Entrar com': t('Entrar com a Steam'), Ligar: t('Ligar Steam') },
  google: { 'Entrar com': t('Entrar com o Google'), Ligar: t('Ligar Google') },
  epic: { 'Entrar com': t('Entrar com a Epic Games'), Ligar: t('Ligar Epic Games') },
  email: { 'Entrar com': t('Entrar com e-mail'), Ligar: t('Ligar e-mail') }
}

interface Props {
  provedores: Provedor[]
  /** Página da verificação humana, antes do código por e-mail. */
  humano: string | null
  /** Começo do texto de cada botão. */
  verbo: 'Entrar com' | 'Ligar'
  aoTerminar: (resultado: ResultadoLogin) => void
}

/** Um botão por forma de entrar. O e-mail abre um diálogo, e os outros abrem o navegador. */
export function BotoesDeLogin({ provedores, humano, verbo, aoTerminar }: Props) {
  const [comEmail, setComEmail] = useState(false)
  return (
    <>
      <div className="logins">
        {provedores.map((provedor, i) => (
          <button
            key={provedor}
            type="button"
            className={i === 0 && verbo === 'Entrar com' ? 'principal' : 'secundario'}
            onClick={() =>
              provedor === 'email' ? setComEmail(true) : void window.kymera.entrar(provedor).then(aoTerminar)
            }
          >
            <IconeLogin provedor={provedor} />
            {ROTULOS[provedor][verbo]}
          </button>
        ))}
      </div>
      {comEmail &&
        // Fora daqui, para não herdar o texto centralizado de quem mostra os botões.
        createPortal(
          <DialogoEmail humano={humano} aoTerminar={aoTerminar} aoFechar={() => setComEmail(false)} />,
          document.body
        )}
    </>
  )
}

/** Primeiro o e-mail, depois o código que chega nele. */
function DialogoEmail({ humano, aoTerminar, aoFechar }: Pick<Props, 'humano' | 'aoTerminar'> & { aoFechar: () => void }) {
  const [email, setEmail] = useState('')
  const [numero, setNumero] = useState('')
  const [enviado, setEnviado] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)

  const pedir = async () => {
    const resultado = await window.kymera.pedirCodigoEmail(email, token)
    // Cada verificação vale uma vez, mesmo quando o envio falha.
    setToken(null)
    setTentativa((n) => n + 1)
    if (resultado.ok) setEnviado(true)
    return resultado
  }
  const entrar = async () => {
    const resultado = await window.kymera.entrarComEmail(numero)
    if (!resultado.ok && !resultado.juntar) return resultado
    aoFechar()
    aoTerminar(resultado)
    return { ok: true as const }
  }

  if (!enviado) {
    return (
      <Dialogo
        key="email"
        titulo={t('Usar o seu e-mail')}
        confirmar={t('Enviar código')}
        ocupado={humano !== null && token === null}
        fecharAoConfirmar={false}
        aoConfirmar={pedir}
        aoFechar={aoFechar}
      >
        <p>{t('Você recebe um código para entrar. Não precisa criar senha.')}</p>
        <label className="campo">
          {t('E-mail')}
          <input
            type="email"
            value={email}
            required
            autoFocus
            autoComplete="email"
            maxLength={254}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {humano && <Humano key={tentativa} pagina={humano} aoMudar={setToken} />}
      </Dialogo>
    )
  }
  return (
    <Dialogo
      key="codigo"
      titulo={t('Digite o código')}
      confirmar={t('Continuar')}
      fecharAoConfirmar={false}
      aoConfirmar={entrar}
      aoFechar={aoFechar}
    >
      <p>
        {t('Enviamos 6 números para')} <strong>{email}</strong>{t('. Eles valem por 10 minutos. Se não chegar, veja a caixa de spam.')}
      </p>
      <label className="campo">
        {t('Código')}
        <input
          className="numero"
          value={numero}
          required
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          onChange={(e) => setNumero(e.target.value)}
        />
      </label>
      <button type="button" className="mais" onClick={() => setEnviado(false)}>
        {t('Trocar o e-mail ou pedir outro código')}
      </button>
    </Dialogo>
  )
}

export function DialogoNome({ atual, aoFechar }: { atual: string; aoFechar: () => void }) {
  const [nome, setNome] = useState(atual)
  return (
    <Dialogo
      titulo={t('Como você quer ser chamado?')}
      confirmar={t('Salvar')}
      aoConfirmar={() => window.kymera.escolherNome(nome)}
      aoFechar={aoFechar}
    >
      <label className="campo">
        {t('Nome no Kymera')}
        <input
          value={nome}
          required
          autoFocus
          maxLength={32}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setNome(e.target.value)}
        />
      </label>
      <p className="nota">{t('Seus amigos veem este nome. Você pode trocar em Editar perfil.')}</p>
    </Dialogo>
  )
}
