/** Chave pública do Turnstile. A secreta fica só no Supabase, em TURNSTILE_SECRET. */
const CHAVE = '0x4AAAAAAHBPEjlqMqsGh6Vn'

const pedido = new URLSearchParams(location.search)
/** Dentro do aplicativo, no login por e-mail. Nos outros logins, a página abre no navegador. */
const noAplicativo = pedido.get('em') === 'app'
if (noAplicativo) document.body.classList.add('no-app')

/** O aplicativo diz o idioma dele. Sem dizer, é português. */
const emIngles = pedido.get('idioma') === 'en'
const TEXTOS = emIngles
  ? {
      titulo: 'Confirm that you are human',
      resumo: 'It is almost always automatic. After that, signing in continues on its own.',
      falhou: 'The check did not load. Check your internet connection or turn off your ad blocker. ',
      outraVez: 'Try again',
      certo: 'All set. Continuing…',
      abrirPeloApp: 'Open sign-in from the Kymera app.'
    }
  : {
      falhou: 'A verificação não carregou. Confira a internet ou desligue o bloqueador de anúncios. ',
      outraVez: 'Tentar de novo',
      certo: 'Tudo certo. Continuando…',
      abrirPeloApp: 'Abra o login pelo aplicativo Kymera.'
    }
if (emIngles) {
  document.documentElement.lang = 'en'
  document.title = `${TEXTOS.titulo} · Kymera Launcher`
  document.querySelector('h1').textContent = TEXTOS.titulo
  document.querySelector('.resumo').textContent = TEXTOS.resumo
}

const situacao = document.getElementById('situacao')

/** O token só serve ao servidor do Kymera, e `_headers` diz quem pode mostrar esta página. */
const avisar = (token) => {
  if (noAplicativo) parent.postMessage({ kymera: 'humano', token }, '*')
}

function falhar() {
  avisar(null)
  situacao.textContent = TEXTOS.falhou
  const outraVez = document.createElement('a')
  outraVez.href = location.href
  outraVez.textContent = TEXTOS.outraVez
  situacao.append(outraVez)
}

function passar(token) {
  situacao.textContent = ''
  if (noAplicativo) return avisar(token)
  situacao.textContent = TEXTOS.certo
  pedido.set('humano', token)
  // Sem deixar esta página no histórico, porque o token só vale uma vez.
  location.replace(`/api/entrar?${pedido}`)
}

if (!noAplicativo && !pedido.has('desafio')) {
  situacao.textContent = TEXTOS.abrirPeloApp
} else if (!window.turnstile) {
  falhar()
} else {
  avisar(null)
  turnstile.render('#desafio', {
    sitekey: CHAVE,
    action: noAplicativo ? 'email' : 'entrar',
    language: emIngles ? 'en' : 'pt-br',
    theme: 'dark',
    size: 'flexible',
    callback: passar,
    'expired-callback': () => avisar(null),
    'error-callback': () => {
      falhar()
      return true
    }
  })
}
