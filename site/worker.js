/** Endereço da função `kymera` no Supabase, sem barra no fim. */
const SERVIDOR = 'https://olozgyqhgdthybrihfnj.supabase.co/functions/v1/kymera'
const API = '/api/'

/** O código de um convite de servidor, com ou sem o traço. */
const CONVITE = /^\/convite\/([A-Z0-9]{4})-?([A-Z0-9]{4})\/?$/i
const DOWNLOADS = 'https://github.com/ornellasdev/KymeraLauncher/releases/latest'
/** Os mesmos de `publico/_headers`, que não vale para o que sai daqui. */
const CABECALHOS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Content-Security-Policy':
    "default-src 'none'; img-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex'
}

/** Leva ao aplicativo quem abriu o link de um convite. Só ele mostra o servidor, depois do login. */
const paginaDoConvite = (inicio, fim) => `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Convite para um servidor · Kymera Launcher</title>
    <meta name="description" content="Abra no Kymera para ver o servidor e entrar.">
    <meta name="theme-color" content="#0c0e13">
    <link rel="icon" href="/icone.svg" type="image/svg+xml">
    <link rel="stylesheet" href="/estilo.css">
  </head>
  <body>
    <main>
      <img class="logo" src="/logo.svg" width="1482" height="512" alt="Kymera Launcher">
      <h1>Convite para um servidor</h1>
      <p class="resumo">Abra no Kymera para ver qual é o servidor e entrar.</p>
      <p><a class="botao" href="kymera://convite/${inicio}${fim}">Abrir no Kymera</a></p>
      <p class="codigo">Código do convite <strong>${inicio}-${fim}</strong></p>
      <p class="detalhe">Ainda não tem o Kymera? <a href="${DOWNLOADS}">Baixe para Windows, Linux ou Android</a>, entre na sua conta e abra este link de novo. Se o botão não funcionar, use o código em Adicionar servidor.</p>
    </main>
    <footer>O Kymera está em Alpha: ainda em construção, com partes que podem falhar ou mudar.</footer>
  </body>
</html>
`

export default {
  /** Repassa /api/* ao servidor e mostra os convites. As outras páginas saem de `publico/` sem passar por aqui. */
  async fetch(pedido) {
    const { pathname, search } = new URL(pedido.url)
    const convite = CONVITE.exec(pathname)
    if (convite) {
      const [, inicio, fim] = convite
      return new Response(paginaDoConvite(inicio.toUpperCase(), fim.toUpperCase()), { headers: CABECALHOS })
    }
    if (!pathname.startsWith(API)) return new Response('Página não encontrada.', { status: 404 })

    const repasse = new Request(`${SERVIDOR}/${pathname.slice(API.length)}${search}`, pedido)
    // O navegador pode mandar cookies de outros sites em ornsoft.com.br, que não interessam ao Supabase.
    repasse.headers.delete('Cookie')

    try {
      // O redirecionamento do login é para o navegador, não para este Worker.
      const resposta = await fetch(new Request(repasse, { redirect: 'manual' }))
      const saida = new Response(resposta.body, resposta)
      saida.headers.delete('Set-Cookie')
      return saida
    } catch (erro) {
      console.error(JSON.stringify({ mensagem: 'O Supabase não respondeu', erro: String(erro) }))
      return Response.json(
        { erro: 'O servidor não respondeu. Tente de novo em alguns minutos.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      )
    }
  }
}
