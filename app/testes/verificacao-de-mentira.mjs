import { readFileSync } from 'node:fs'

const SITE = new URL('../../site/publico/', import.meta.url)
const TIPOS = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' }

/** Endereço que o servidor manda em `/entrar/opcoes`. */
export const PAGINA_HUMANA = 'https://kymera.ornsoft.com.br/verificar?em=app'

/** Cabeçalhos que `_headers` dá à página. `deOnde` faz o papel do aplicativo do celular. */
function cabecalhos(deOnde) {
  // No Windows, o Git põe \r no fim das linhas.
  const arquivo = readFileSync(new URL('_headers', SITE), 'utf8').replaceAll('\r', '')
  const regra = arquivo.split('\n/verificar\n')[1].replace('https://localhost', deOnde)
  return Object.fromEntries(
    regra.split('\n').filter((l) => /^ {2}[^!]/.test(l)).map((l) => [l.trim().split(': ')[0], l.slice(l.indexOf(': ') + 2)])
  )
}

/** Um Turnstile que aprova depois de um clique. Cada token é diferente. */
const TURNSTILE = `let n = 0
window.turnstile = {
  render(onde, { action, callback }) {
    const botao = document.createElement('button')
    botao.textContent = 'Sou humano'
    botao.onclick = () => callback(action + '-' + Date.now() + '-' + ++n)
    document.querySelector(onde).append(botao)
  }
}`

/** Entrega a página de verificação de verdade, com os cabeçalhos dela, e um Turnstile de mentira. */
export async function mostrarVerificacao(contexto, deOnde = 'https://localhost') {
  await contexto.route('https://challenges.cloudflare.com/**', (rota) =>
    rota.fulfill({ contentType: TIPOS.js, body: TURNSTILE })
  )
  await contexto.route(/^https:\/\/kymera\.ornsoft\.com\.br\/(verificar(\.js)?|estilo\.css|logo\.svg|icone\.svg)(\?|$)/, (rota) => {
    const nome = new URL(rota.request().url()).pathname.slice(1)
    const arquivo = nome === 'verificar' ? 'verificar.html' : nome
    return rota.fulfill({
      headers: nome === 'verificar' ? cabecalhos(deOnde) : {},
      contentType: TIPOS[arquivo.split('.').at(-1)],
      body: readFileSync(new URL(arquivo, SITE))
    })
  })
}
