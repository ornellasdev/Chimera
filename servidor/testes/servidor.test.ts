import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { describe, it } from 'node:test'
import type { Banco } from '../supabase/functions/kymera/banco.ts'
import { Memoria } from '../supabase/functions/kymera/memoria.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'

const STEAM_ID = '76561197972611406'
const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const VERIFICADOR = 'v'.repeat(43)
const DESAFIO = createHash('sha256').update(VERIFICADOR).digest('base64url')

/** Respostas da Steam para as conquistas de cada jogo. */
function conquistas(appId: string): Response {
  const falha = (error: string, status: number) =>
    Response.json({ playerstats: { error, success: false } }, { status })
  if (appId === '100') {
    const achievements = [1, 0, 1].map((achieved, i) => ({
      apiname: `c${i}`,
      achieved,
      unlocktime: i === 0 ? 1767323045 : 0,
      name: `Conquista ${i}`,
      description: i === 2 ? '' : `Descrição ${i}`
    }))
    return Response.json({ playerstats: { steamID: STEAM_ID, achievements, success: true } })
  }
  if (appId === '200') return Response.json({ playerstats: { steamID: STEAM_ID, success: true } })
  if (appId === '300') return falha('Requested app has no stats', 400)
  if (appId === '400') return falha('Profile is not public', 403)
  return new Response('chave-secreta', { status: 500 })
}

/** Lista de conquistas do jogo 100. A de número 1 é secreta. */
const LISTA = {
  game: {
    availableGameStats: {
      achievements: [0, 1].map((i) => ({
        name: `c${i}`,
        displayName: `Conquista ${i}`,
        hidden: i,
        icon: `https://a/c${i}.jpg`,
        icongray: `https://a/c${i}-cinza.jpg`
      }))
    }
  }
}

/** Steam de mentira. */
function criar({ valido = true, privado = false, fora = false, chaveSteam = 'chave-secreta', suspensa = false } = {}) {
  const pedidos: URL[] = []
  const buscar = (async (entrada: string | URL, opcoes?: RequestInit) => {
    const url = new URL(entrada)
    pedidos.push(url)
    if (fora) return new Response('chave-secreta', { status: 503 })
    if (url.pathname === '/openid/login') {
      const corpo = opcoes?.body as URLSearchParams
      assert.equal(corpo.get('openid.mode'), 'check_authentication')
      return new Response(`ns:http://specs.openid.net/auth/2.0\nis_valid:${valido}\n`)
    }
    assert.equal(url.searchParams.get('key'), 'chave-secreta')
    if (url.pathname.includes('GetPlayerSummaries')) {
      return Response.json({ response: { players: [{ personaname: 'Ana', avatarfull: 'https://a/b.jpg' }] } })
    }
    if (url.pathname.includes('GetSchemaForGame')) return Response.json(LISTA)
    if (url.pathname.includes('GetPlayerAchievements')) return conquistas(url.searchParams.get('appid')!)
    if (privado) return Response.json({ response: {} })
    return Response.json({
      response: {
        game_count: 2,
        games: [
          { appid: 100, name: 'Farol', playtime_forever: 150, rtime_last_played: 1767323045 },
          { appid: 600, name: 'Maré', playtime_forever: 0, rtime_last_played: 0 }
        ]
      }
    })
  }) as typeof fetch
  /** Banco de mentira com uma conta da Steam. O de verdade é testado em `contas.test.ts`. */
  const conta = { id: 'conta', nome: 'Ana', avatar: null, nomeEscolhido: false, fotoEscolhida: false, descricao: '', fundo: null, steamId: STEAM_ID, logins: [], suspensa }
  let criada = suspensa
  const banco: Banco = async (funcao) => {
    if (funcao === 'entrar') criada = true
    return funcao === 'entrar' ? conta.id : criada ? conta : null
  }
  const app = criarServidor({
    chaveSteam,
    segredo: SEGREDO,
    enderecoPublico: 'https://kymera.exemplo/functions/v1/kymera',
    banco,
    buscar
  })
  return { app, pedidos }
}

type App = ReturnType<typeof criar>['app']

/** Vai até a Steam e devolve o endereço de volta, com a resposta que ela daria. */
async function irAteSteam(app: App, mudar: Record<string, string> = {}, destino = 'porta=50000'): Promise<string> {
  const ida = await app.request(`/kymera/entrar?${destino}&desafio=${DESAFIO}`)
  assert.equal(ida.status, 302)
  const steam = new URL(ida.headers.get('Location')!)
  assert.equal(steam.origin + steam.pathname, 'https://steamcommunity.com/openid/login')
  assert.equal(steam.searchParams.get('openid.realm'), 'https://kymera.exemplo')
  const returnTo = steam.searchParams.get('openid.return_to')!
  const volta = new URL(returnTo)
  const resposta = {
    ns: 'http://specs.openid.net/auth/2.0',
    mode: 'id_res',
    op_endpoint: 'https://steamcommunity.com/openid/login',
    claimed_id: `https://steamcommunity.com/openid/id/${STEAM_ID}`,
    identity: `https://steamcommunity.com/openid/id/${STEAM_ID}`,
    return_to: returnTo,
    response_nonce: '2026-01-01T00:00:00Zabc',
    assoc_handle: '1234567890',
    signed: 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle',
    sig: 'x',
    ...mudar
  }
  for (const [chave, valor] of Object.entries(resposta)) volta.searchParams.set(`openid.${chave}`, valor)
  // O Supabase entrega o pedido à função sem o começo do endereço público.
  assert.equal(volta.origin + volta.pathname, 'https://kymera.exemplo/functions/v1/kymera/entrar/volta')
  volta.pathname = '/kymera/entrar/volta'
  return volta.href
}

const trocar = (app: App, codigo: string, verificador = VERIFICADOR) =>
  app.request('/kymera/sessao', { method: 'POST', body: JSON.stringify({ codigo, verificador }) })

async function entrar(app: App): Promise<{ Authorization: string }> {
  const volta = await app.request(await irAteSteam(app))
  const local = new URL(volta.headers.get('Location')!)
  assert.equal(local.origin, 'http://127.0.0.1:50000')
  const resposta = await trocar(app, local.searchParams.get('codigo')!)
  assert.equal(resposta.status, 200)
  const { token } = (await resposta.json()) as { token: string }
  return { Authorization: `Bearer ${token}` }
}

describe('login', () => {
  it('leva da Steam até uma sessão que mostra o perfil', async () => {
    const { app } = criar()
    const perfil = await app.request('/kymera/eu/perfil', { headers: await entrar(app) })
    assert.deepEqual(await perfil.json(), {
      id: 'conta',
      steamId: STEAM_ID,
      nome: 'Ana',
      avatar: 'https://a/b.jpg',
      logins: [],
      semNome: false,
      fotoEscolhida: false,
      descricao: '',
      fundo: null
    })
  })

  it('recusa porta e desafio inválidos', async () => {
    const { app } = criar()
    for (const consulta of ['', 'porta=80', 'porta=99999', 'porta=5000@x.y']) {
      assert.equal((await app.request(`/kymera/entrar?${consulta}&desafio=${DESAFIO}`)).status, 400)
    }
    assert.equal((await app.request('/kymera/entrar?porta=50000&desafio=curto')).status, 400)
  })

  it('recusa respostas que a Steam não confirma', async () => {
    const { app } = criar({ valido: false })
    assert.equal((await app.request(await irAteSteam(app))).status, 400)
  })

  it('recusa respostas de outro site ou incompletas sem perguntar à Steam', async () => {
    const { app, pedidos } = criar()
    const falsas: Record<string, string>[] = [
      { return_to: 'https://outro.exemplo/functions/v1/kymera/entrar/volta' },
      { op_endpoint: 'https://outro.exemplo/openid' },
      { claimed_id: `https://outro.exemplo/openid/id/${STEAM_ID}` },
      { identity: 'https://steamcommunity.com/openid/id/76561197960265729' },
      { signed: 'signed,op_endpoint' }
    ]
    for (const falsa of falsas) {
      assert.equal((await app.request(await irAteSteam(app, falsa))).status, 400)
    }
    const volta = await irAteSteam(app)
    const duplicada = `${volta}&openid.claimed_id=${encodeURIComponent('https://steamcommunity.com/openid/id/76561197960265729')}`
    assert.equal((await app.request(duplicada)).status, 400)
    assert.equal(pedidos.length, 0)
  })

  it('avisa o aplicativo quando a pessoa cancela', async () => {
    const { app } = criar()
    const volta = await app.request(await irAteSteam(app, { mode: 'cancel' }))
    assert.equal(volta.headers.get('Location'), 'http://127.0.0.1:50000/?erro=cancelado')
  })

  it('devolve a pessoa ao aplicativo do Android', async () => {
    const { app } = criar()
    const volta = await app.request(await irAteSteam(app, {}, 'app=android'))
    const local = volta.headers.get('Location')!
    assert.ok(local.startsWith('br.com.ornsoft.kymera:/entrar?codigo='))
    assert.equal((await trocar(app, new URL(local).searchParams.get('codigo')!)).status, 200)
    const cancelado = await app.request(await irAteSteam(app, { mode: 'cancel' }, 'app=android'))
    assert.equal(cancelado.headers.get('Location'), 'br.com.ornsoft.kymera:/entrar?erro=cancelado')
  })

  it('só entrega a sessão a quem começou o login', async () => {
    const { app } = criar()
    const volta = await app.request(await irAteSteam(app))
    const codigo = new URL(volta.headers.get('Location')!).searchParams.get('codigo')!
    assert.equal((await trocar(app, codigo, 'outro')).status, 400)
    assert.equal((await trocar(app, 'lixo')).status, 400)
    // Um código de login não vale como sessão.
    const uso = await app.request('/kymera/eu/perfil', { headers: { Authorization: `Bearer ${codigo}` } })
    assert.equal(uso.status, 401)
  })
})

describe('saúde', () => {
  it('avisa quando falta a chave da Steam', async () => {
    assert.equal((await criar().app.request('/kymera/saude')).status, 200)
    const { app, pedidos } = criar({ chaveSteam: '' })
    assert.equal((await app.request('/kymera/saude')).status, 503)
    const token = new Selo(SEGREDO).criar('sessao', { steamId: STEAM_ID }, 60)
    const headers = { Authorization: `Bearer ${token}` }
    assert.equal((await app.request('/kymera/eu/jogos', { headers })).status, 502)
    assert.equal(pedidos.length, 0)
  })
})

describe('conta', () => {
  it('recusa token antigo de conta suspensa em /eu/jogos', async () => {
    const { app, pedidos } = criar({ suspensa: true })
    const token = new Selo(SEGREDO).criar('sessao', { steamId: STEAM_ID }, 60)
    const resposta = await app.request('/kymera/eu/jogos', { headers: { Authorization: `Bearer ${token}` } })
    assert.equal(resposta.status, 401)
    assert.equal(pedidos.length, 0)
  })

  it('exige sessão', async () => {
    const { app, pedidos } = criar()
    assert.equal((await app.request('/kymera/eu/jogos')).status, 401)
    assert.equal((await app.request('/kymera/eu/jogos', { headers: { Authorization: 'Bearer a.b' } })).status, 401)
    assert.equal(pedidos.length, 0)
  })

  it('lista os jogos e não repete a consulta à Steam', async () => {
    const { app, pedidos } = criar()
    const headers = await entrar(app)
    pedidos.length = 0
    await app.request('/kymera/eu/jogos', { headers })
    const resposta = await app.request('/kymera/eu/jogos', { headers })
    assert.deepEqual(await resposta.json(), {
      jogos: [
        { appId: '100', nome: 'Farol', minutosJogados: 150, ultimaVez: '2026-01-02T03:04:05.000Z' },
        { appId: '600', nome: 'Maré', minutosJogados: 0, ultimaVez: null }
      ]
    })
    assert.equal(pedidos.length, 1)
  })

  it('diferencia conta privada de conta sem jogos', async () => {
    const { app } = criar({ privado: true })
    const resposta = await app.request('/kymera/eu/jogos', { headers: await entrar(app) })
    assert.deepEqual(await resposta.json(), { jogos: null })
  })

  it('conta as conquistas e deixa de fora os jogos que a Steam não respondeu', async (t) => {
    t.mock.method(console, 'error', () => {})
    const { app, pedidos } = criar()
    const headers = await entrar(app)
    pedidos.length = 0
    const resposta = await app.request('/kymera/eu/conquistas?jogos=100,200,300,400,500', { headers })
    assert.deepEqual(await resposta.json(), {
      conquistas: { 100: { feitas: 2, total: 3 }, 200: null, 300: null }
    })
    assert.equal(pedidos.length, 5)
    await app.request('/kymera/eu/conquistas?jogos=100', { headers })
    assert.equal(pedidos.length, 5)
  })

  it('mostra cada conquista e não conta as secretas que faltam', async () => {
    const { app, pedidos } = criar()
    const headers = await entrar(app)
    pedidos.length = 0
    const resposta = await app.request('/kymera/eu/conquistas/100', { headers })
    assert.deepEqual(await resposta.json(), {
      conquistas: [
        {
          nome: 'Conquista 0',
          descricao: 'Descrição 0',
          icone: 'https://a/c0.jpg',
          feita: true,
          feitaEm: '2026-01-02T03:04:05.000Z'
        },
        { nome: null, descricao: null, icone: 'https://a/c1-cinza.jpg', feita: false, feitaEm: null },
        // A lista do jogo não tem esta, então ela fica sem ícone.
        { nome: 'Conquista 2', descricao: null, icone: null, feita: true, feitaEm: null }
      ]
    })
    assert.ok(pedidos.every((p) => p.searchParams.get('l') === 'brazilian'))
    await app.request('/kymera/eu/conquistas/100', { headers })
    assert.equal(pedidos.length, 2)
    // Quem usa em inglês não recebe a lista guardada em português.
    await app.request('/kymera/eu/conquistas/100', { headers: { ...headers, 'Kymera-Idioma': 'en' } })
    assert.equal(pedidos.length, 3)
    assert.equal(pedidos[2]!.searchParams.get('l'), 'english')
  })

  it('devolve uma lista vazia para jogos sem conquistas e recusa jogos inválidos', async () => {
    const { app } = criar()
    const headers = await entrar(app)
    assert.deepEqual(await (await app.request('/kymera/eu/conquistas/300', { headers })).json(), {
      conquistas: []
    })
    assert.equal((await app.request('/kymera/eu/conquistas/abc', { headers })).status, 400)
    assert.equal((await app.request('/kymera/eu/conquistas/100')).status, 401)
  })

  it('recusa listas de jogos inválidas sem perguntar à Steam', async () => {
    const { app, pedidos } = criar()
    const headers = await entrar(app)
    pedidos.length = 0
    const muitos = Array.from({ length: 21 }, (_, i) => i + 1).join(',')
    for (const lista of ['', 'abc', '100,', '100%26key=x', muitos]) {
      const resposta = await app.request(`/kymera/eu/conquistas?jogos=${lista}`, { headers })
      assert.equal(resposta.status, 400, lista)
    }
    assert.equal((await app.request('/kymera/eu/conquistas?jogos=100')).status, 401)
    assert.equal(pedidos.length, 0)
  })

  it('não vaza a chave quando a Steam falha', async (t) => {
    const registro = t.mock.method(console, 'error', () => {})
    const { app } = criar({ fora: true })
    const token = new Selo(SEGREDO).criar('sessao', { steamId: STEAM_ID }, 60)
    const resposta = await app.request('/kymera/eu/jogos', { headers: { Authorization: `Bearer ${token}` } })
    assert.equal(resposta.status, 502)
    const visto = (await resposta.text()) + JSON.stringify(registro.mock.calls.map((c) => c.arguments))
    assert.ok(!visto.includes('chave-secreta'))
  })
})

describe('peças', () => {
  it('o selo recusa textos vencidos, alterados ou de outro uso', () => {
    const selo = new Selo(SEGREDO)
    const texto = selo.criar('sessao', { a: '1' }, 60, 0)
    assert.deepEqual(selo.ler('sessao', texto, 59_000), { a: '1' })
    assert.equal(selo.ler('sessao', texto, 60_000), null)
    assert.equal(selo.ler('codigo', texto, 0), null)
    assert.equal(selo.ler('sessao', `x${texto}`, 0), null)
    assert.equal(new Selo('outro-segredo-com-mais-de-32-letras!').ler('sessao', texto, 0), null)
    assert.throws(() => new Selo('curto'))
  })

  it('a memória respeita o limite e esquece falhas', async () => {
    const memoria = new Memoria<number>(60_000, 1)
    let buscas = 0
    const buscar = async () => ++buscas
    await memoria.obter('a', buscar)
    await memoria.obter('b', buscar)
    assert.equal(await memoria.obter('a', buscar), 3)
    await assert.rejects(memoria.obter('c', async () => Promise.reject(new Error('x'))))
    assert.equal(await memoria.obter('c', buscar), 4)
  })
})
