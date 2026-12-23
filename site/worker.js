/** Endereço da função `kymera` no Supabase, sem barra no fim. */
const SERVIDOR = 'https://olozgyqhgdthybrihfnj.supabase.co/functions/v1/kymera'
const API = '/api/'

export default {
  /** Repassa /api/* ao servidor. As páginas saem de `publico/` sem passar por aqui. */
  async fetch(pedido) {
    const { pathname, search } = new URL(pedido.url)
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
