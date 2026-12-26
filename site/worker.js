/** Endereço da função `kymera` no Supabase, sem barra no fim. */
const SERVIDOR = 'https://olozgyqhgdthybrihfnj.supabase.co/functions/v1/kymera'
const API = '/api/'

/** O código de um convite de servidor, com ou sem o traço. */
const CONVITE = /^\/convite\/([A-Z0-9]{4})-?([A-Z0-9]{4})\/?$/i
/** O código de uma partida marcada. */
const PARTIDA = /^\/partida\/([A-Z0-9]{8})\/?$/i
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

/** Leva ao aplicativo quem abriu um link. Só ele mostra o que há nele, depois do login. */
const pagina = ({ titulo, resumo, endereco, codigo, ajuda }) => `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${titulo} · Kymera Launcher</title>
    <meta name="description" content="${resumo}">
    <meta name="theme-color" content="#0c0e13">
    <link rel="icon" href="/icone.svg" type="image/svg+xml">
    <link rel="stylesheet" href="/estilo.css">
  </head>
  <body>
    <main>
      <img class="logo" src="/logo.svg" width="1482" height="512" alt="Kymera Launcher">
      <h1>${titulo}</h1>
      <p class="resumo">${resumo}</p>
      <p><a class="botao" href="kymera://${endereco}">Abrir no Kymera</a></p>
${codigo ? `      <p class="codigo">Código do convite <strong>${codigo}</strong></p>\n` : ''}      <p class="detalhe">Ainda não tem o Kymera? <a href="${DOWNLOADS}">Baixe para Windows, Linux ou Android</a>, entre na sua conta e abra este link de novo. ${ajuda}</p>
    </main>
    <footer>O Kymera está em Alpha: ainda em construção, com partes que podem falhar ou mudar.</footer>
  </body>
</html>
`

const paginaDoConvite = (inicio, fim) =>
  pagina({
    titulo: 'Convite para um servidor',
    resumo: 'Abra no Kymera para ver qual é o servidor e entrar.',
    endereco: `convite/${inicio}${fim}`,
    codigo: `${inicio}-${fim}`,
    ajuda: 'Se o botão não funcionar, use o código em Adicionar servidor.'
  })

const CABECALHOS_TEXTO = { ...CABECALHOS, 'Content-Type': 'text/plain; charset=utf-8' }
const CABECALHOS_JSON = { ...CABECALHOS, 'Content-Type': 'application/json; charset=utf-8' }

const paginaDaPartida = (codigo) =>
  pagina({
    titulo: 'Convite para uma partida',
    resumo: 'Abra no Kymera para ver o jogo, a hora e quem vai.',
    endereco: `partida/${codigo}`,
    ajuda: 'Só quem foi convidado, ou está no servidor da partida, consegue ver.'
  })

const responderPagina = (pedido, corpo) => {
  if (pedido.method !== 'GET' && pedido.method !== 'HEAD') {
    return new Response('Método não permitido.', { status: 405, headers: { ...CABECALHOS_TEXTO, Allow: 'GET, HEAD' } })
  }
  return new Response(pedido.method === 'HEAD' ? null : corpo, { headers: CABECALHOS })
}

export default {
  /** Repassa /api/* ao servidor e mostra os convites de servidores e partidas. As outras páginas saem de `publico/` sem passar por aqui. */
  async fetch(pedido) {
    const { pathname, search } = new URL(pedido.url)
    const convite = CONVITE.exec(pathname)
    if (convite) {
      const [, inicio, fim] = convite
      return responderPagina(pedido, paginaDoConvite(inicio.toUpperCase(), fim.toUpperCase()))
    }
    const partida = PARTIDA.exec(pathname)
    if (partida) return responderPagina(pedido, paginaDaPartida(partida[1].toUpperCase()))
    if (!pathname.startsWith(API)) return new Response('Página não encontrada.', { status: 404, headers: CABECALHOS_TEXTO })

    const caminho = pathname.slice(API.length)
    let decodificado
    try {
      decodificado = decodeURIComponent(caminho)
    } catch {
      return new Response('Pedido inválido.', { status: 400, headers: CABECALHOS_TEXTO })
    }
    if (/(?:^|\/)\.\.(?:\/|$)|\\/.test(decodificado) || /%2f|%5c/i.test(caminho)) {
      return new Response('Pedido inválido.', { status: 400, headers: CABECALHOS_TEXTO })
    }

    const repasse = new Request(`${SERVIDOR}/${caminho}${search}`, pedido)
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
        { status: 502, headers: CABECALHOS_JSON }
      )
    }
  }
}
