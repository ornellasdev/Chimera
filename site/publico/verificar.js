/** Chave pública do Turnstile. A secreta fica só no Supabase, em TURNSTILE_SECRET. */
const CHAVE = '0x4AAAAAAHBPEjlqMqsGh6Vn'

const pedido = new URLSearchParams(location.search)
/** Dentro do aplicativo, no login por e-mail. Nos outros logins, a página abre no navegador. */
const noAplicativo = pedido.get('em') === 'app'
if (noAplicativo) document.body.classList.add('no-app')

const situacao = document.getElementById('situacao')

/** O token só serve ao servidor do Kymera, e `_headers` diz quem pode mostrar esta página. */
const avisar = (token) => {
  if (noAplicativo) parent.postMessage({ kymera: 'humano', token }, '*')
}

function falhar() {
  avisar(null)
  situacao.textContent = 'A verificação não carregou. Confira a internet ou desligue o bloqueador de anúncios. '
  const outraVez = document.createElement('a')
  outraVez.href = location.href
  outraVez.textContent = 'Tentar de novo'
  situacao.append(outraVez)
}

function passar(token) {
  situacao.textContent = ''
  if (noAplicativo) return avisar(token)
  situacao.textContent = 'Tudo certo. Continuando…'
  pedido.set('humano', token)
  // Sem deixar esta página no histórico, porque o token só vale uma vez.
  location.replace(`/api/entrar?${pedido}`)
}

if (!noAplicativo && !pedido.has('desafio')) {
  situacao.textContent = 'Abra o login pelo aplicativo Kymera.'
} else if (!window.turnstile) {
  falhar()
} else {
  avisar(null)
  turnstile.render('#desafio', {
    sitekey: CHAVE,
    action: noAplicativo ? 'email' : 'entrar',
    language: 'pt-br',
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
