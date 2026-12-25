import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import worker from '../worker.js'

const buscaOriginal = globalThis.fetch
afterEach(() => {
  globalThis.fetch = buscaOriginal
})

/** Troca a rede por uma resposta fixa e guarda o pedido que o Worker mandaria ao Supabase. */
function servidorFalso(resposta) {
  const pedidos = []
  globalThis.fetch = async (pedido) => {
    pedidos.push(pedido)
    return resposta
  }
  return pedidos
}

test('repassa caminho, consulta, método, corpo e sessão', async () => {
  const pedidos = servidorFalso(Response.json({ token: 'abc' }))
  const resposta = await worker.fetch(
    new Request('https://kymera.ornsoft.com.br/api/sessao?a=1%202', {
      method: 'POST',
      headers: { Authorization: 'Bearer xyz', 'Content-Type': 'application/json' },
      body: '{"codigo":"c"}'
    })
  )
  assert.equal(pedidos[0].url, 'https://olozgyqhgdthybrihfnj.supabase.co/functions/v1/kymera/sessao?a=1%202')
  assert.equal(pedidos[0].method, 'POST')
  assert.equal(pedidos[0].headers.get('Authorization'), 'Bearer xyz')
  assert.equal(await pedidos[0].text(), '{"codigo":"c"}')
  assert.deepEqual(await resposta.json(), { token: 'abc' })
})

test('entrega o redirecionamento ao navegador em vez de segui-lo', async () => {
  const pedidos = servidorFalso(new Response(null, { status: 302, headers: { Location: 'http://127.0.0.1:5000/' } }))
  const resposta = await worker.fetch(new Request('https://kymera.ornsoft.com.br/api/entrar'))
  assert.equal(pedidos[0].redirect, 'manual')
  assert.equal(resposta.status, 302)
  assert.equal(resposta.headers.get('Location'), 'http://127.0.0.1:5000/')
})

test('não troca cookies entre o domínio e o Supabase', async () => {
  const pedidos = servidorFalso(new Response('ok', { headers: { 'Set-Cookie': 'a=1' } }))
  const resposta = await worker.fetch(
    new Request('https://kymera.ornsoft.com.br/api/saude', { headers: { Cookie: 'outro_site=segredo' } })
  )
  assert.equal(pedidos[0].headers.get('Cookie'), null)
  assert.equal(resposta.headers.get('Set-Cookie'), null)
})

test('fora de /api/ responde 404 sem chamar o servidor', async () => {
  const pedidos = servidorFalso(new Response('ok'))
  for (const caminho of ['/api', '/apis/saude', '/api/../outra', '/outra']) {
    const resposta = await worker.fetch(new Request(`https://kymera.ornsoft.com.br${caminho}`))
    assert.equal(resposta.status, 404, caminho)
  }
  assert.equal(pedidos.length, 0)
})

test('a página do convite leva ao aplicativo, sem chamar o servidor', async () => {
  const pedidos = servidorFalso(new Response('ok'))
  for (const caminho of ['/convite/TAVE2345', '/convite/tave-2345', '/convite/TAVE2345/']) {
    const resposta = await worker.fetch(new Request(`https://kymera.ornsoft.com.br${caminho}`))
    assert.equal(resposta.status, 200, caminho)
    assert.match(resposta.headers.get('Content-Security-Policy'), /default-src 'none'/)
    assert.equal(resposta.headers.get('X-Robots-Tag'), 'noindex')
    const pagina = await resposta.text()
    assert.match(pagina, /href="kymera:\/\/convite\/TAVE2345"/)
    assert.match(pagina, /TAVE-2345/)
  }
  assert.equal(pedidos.length, 0)
})

test('a página da partida leva ao aplicativo, sem chamar o servidor', async () => {
  const pedidos = servidorFalso(new Response('ok'))
  const resposta = await worker.fetch(new Request('https://kymera.ornsoft.com.br/partida/mare2345'))
  assert.equal(resposta.status, 200)
  assert.equal(resposta.headers.get('X-Robots-Tag'), 'noindex')
  const pagina = await resposta.text()
  assert.match(pagina, /href="kymera:\/\/partida\/MARE2345"/)
  assert.doesNotMatch(pagina, /Código do convite|undefined/)
  assert.equal(pedidos.length, 0)
})

test('só abre a página para um código de convite', async () => {
  for (const caminho of ['/convite/', '/convite/TAVE23456', '/convite/%3Cscript%3E', '/convite/TAVE2345/mais', '/partida/', '/partida/MARE23456', '/partida/%3Cscript%3E']) {
    const resposta = await worker.fetch(new Request(`https://kymera.ornsoft.com.br${caminho}`))
    assert.equal(resposta.status, 404, caminho)
  }
})

test('avisa quando o servidor não responde', async (t) => {
  t.mock.method(console, 'error', () => {})
  globalThis.fetch = async () => {
    throw new Error('sem rede')
  }
  const resposta = await worker.fetch(new Request('https://kymera.ornsoft.com.br/api/saude'))
  assert.equal(resposta.status, 502)
  assert.match((await resposta.json()).erro, /Tente de novo/)
})
