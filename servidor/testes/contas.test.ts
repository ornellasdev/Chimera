import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import { criarCarteiro, lerEmail } from '../supabase/functions/kymera/email.ts'
import { criarPorteiro, type Porteiro } from '../supabase/functions/kymera/humano.ts'
import { criarEpic, criarGoogle } from '../supabase/functions/kymera/provedores.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const ANA = '76561197972611401'
const BIA = '76561197972611402'
const CAIO = '76561197972611403'
const NOMES: Record<string, string> = { [ANA]: 'Ana', [BIA]: 'Bia', [CAIO]: 'Caio' }
const VOLTA = 'https://kymera.exemplo/api/entrar/volta'
const VERIFICADOR = 'v'.repeat(43)
const DESAFIO = createHash('sha256').update(VERIFICADOR).digest('base64url')

/** Pessoa que o Google e a Epic dizem que entrou. */
let quem = 'g1'
let destinatario = 'app-google'
/** Últimos números enviados por e-mail. */
let enviados: [string, string][] = []
let emailFora = false
let steamFora = false

/** Steam, Google e Epic de mentira. */
const buscar = (async (entrada: string | URL, opcoes?: RequestInit) => {
  const url = new URL(entrada)
  if (url.host === 'steamcommunity.com') return new Response('is_valid:true\n')
  if (url.host === 'api.steampowered.com') {
    if (steamFora) return new Response('', { status: 403 })
    const id = url.searchParams.get('steamids')!
    if (url.pathname.includes('GetOwnedGames')) return Response.json({ response: { game_count: 0 } })
    return Response.json({ response: { players: [{ personaname: NOMES[id], avatarfull: `https://a/${id}.jpg` }] } })
  }
  const corpo = opcoes?.body as URLSearchParams
  if (url.pathname.endsWith('/token')) {
    if (corpo.get('code') !== 'certo' || corpo.get('redirect_uri') !== VOLTA) return new Response('', { status: 400 })
  }
  if (url.host === 'oauth2.googleapis.com') {
    assert.equal(corpo.get('client_secret'), 'segredo-google')
    const dados = {
      iss: 'https://accounts.google.com', aud: destinatario, sub: quem, exp: Date.now() / 1000 + 60,
      name: 'Gil Souza', given_name: 'Gil'
    }
    return Response.json({ id_token: `x.${Buffer.from(JSON.stringify(dados)).toString('base64url')}.x` })
  }
  assert.equal(url.host, 'api.epicgames.dev')
  const autorizacao = new Headers(opcoes?.headers).get('Authorization')
  if (url.pathname.endsWith('/token')) {
    assert.equal(autorizacao, `Basic ${btoa('app-epic:segredo-epic')}`)
    return Response.json({ access_token: 'acesso' })
  }
  assert.equal(autorizacao, 'Bearer acesso')
  return Response.json({ sub: quem, preferred_username: 'GilNaEpic' })
}) as typeof fetch

const criar = (porteiro: Porteiro | null = null) =>
  criarServidor({
    porteiro,
    chaveSteam: 'x',
    segredo: SEGREDO,
    enderecoPublico: 'https://kymera.exemplo/api',
    banco,
    buscar,
    provedores: {
      google: criarGoogle({ id: 'app-google', segredo: 'segredo-google' }, buscar),
      epic: criarEpic({ id: 'app-epic', segredo: 'segredo-epic' }, buscar)
    },
    carteiro: async (email, numero) => {
      if (emailFora) throw new Error('fora do ar')
      enviados.push([email, numero])
    }
  })
const app = criar()

async function pedir(method: string, caminho: string, corpo?: unknown, token?: string) {
  const resposta = await app.request(`/kymera${caminho}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    ...(corpo !== undefined && { body: JSON.stringify(corpo) })
  })
  return { status: resposta.status, corpo: (await resposta.json()) as any }
}

/** Passa pelo navegador e devolve para onde o servidor mandou. */
async function irAoProvedor(provedor: string, resposta: Record<string, string> = { code: 'certo' }) {
  const ida = await app.request(`/kymera/entrar?porta=50000&desafio=${DESAFIO}&provedor=${provedor}`)
  assert.equal(ida.status, 302)
  const site = new URL(ida.headers.get('Location')!)
  assert.equal(site.searchParams.get('redirect_uri'), VOLTA)
  const volta = new URLSearchParams({ state: site.searchParams.get('state')!, ...resposta })
  return { site, volta: await app.request(`/kymera/entrar/volta?${volta}`) }
}

async function codigoDe(provedor: 'google' | 'epic', sujeito: string): Promise<string> {
  quem = sujeito
  const { volta } = await irAoProvedor(provedor)
  const local = new URL(volta.headers.get('Location')!)
  assert.equal(local.origin, 'http://127.0.0.1:50000')
  return local.searchParams.get('codigo')!
}

async function codigoDoEmail(email: string): Promise<string> {
  assert.equal((await pedir('POST', '/email', { email })).status, 200)
  const numero = enviados.at(-1)![1]
  return (await pedir('POST', '/email/conferir', { email, numero, desafio: DESAFIO })).corpo.codigo
}

/** O mesmo código que o login da Steam entrega, testado em `servidor.test.ts`. */
const codigoDaSteam = (sujeito: string) =>
  new Selo(SEGREDO).criar('codigo', { provedor: 'steam', sujeito, desafio: DESAFIO }, 60)

const sessao = async (codigo: string): Promise<string> =>
  (await pedir('POST', '/sessao', { codigo, verificador: VERIFICADOR })).corpo.token
const sessaoAntiga = (steamId: string) => new Selo(SEGREDO).criar('sessao', { steamId }, 60)
const ligar = (token: string, codigo: string, juntar?: boolean) =>
  pedir('POST', '/eu/logins', { codigo, verificador: VERIFICADOR, juntar }, token)
const verPerfil = async (token: string) => (await pedir('GET', '/eu/perfil', undefined, token)).corpo
const provedores = async (token: string) => (await verPerfil(token)).logins.map((l: any) => l.provedor)
const verAmigos = async (token: string) =>
  (await pedir('POST', '/eu/presenca', { estado: 'online', jogo: null }, token)).corpo
const contar = async (tabela: string) =>
  Number((await pg.query<{ n: number }>(`select count(*) as n from public.${tabela}`)).rows[0]!.n)

async function ficarAmigos(a: string, b: string) {
  await pedir('POST', '/eu/amigos', { codigo: (await verAmigos(b)).codigo }, a)
  await pedir('POST', '/eu/amigos', { codigo: (await verAmigos(a)).codigo }, b)
}

before(() =>
  montarBanco({
    // Amigos que já existiam quando a conta era só o SteamID.
    'logins.sql': () =>
      pg.exec(`
        select public.salvar_pessoa('${ANA}', 'Ana', null, 'AAAAAAAA');
        select public.salvar_pessoa('${BIA}', 'Bia', null, 'BBBBBBBB');
        select public.salvar_pessoa('${CAIO}', 'Caio', null, 'CCCCCCCC');
        select public.pedir_amizade('${ANA}', 'BBBBBBBB');
        select public.pedir_amizade('${BIA}', 'AAAAAAAA');
        select public.pedir_amizade('${CAIO}', 'AAAAAAAA');`)
  })
)
after(() => pg.close())
// O primeiro teste vê o que a migração deixou.
let migrado = false
beforeEach(async () => {
  if (migrado) await limparBanco()
  migrado = true
  quem = 'g1'
  destinatario = 'app-google'
  enviados = []
  emailFora = false
})

describe('formas de entrar', () => {
  it('mantém as contas, os códigos e as amizades de quem já usava', async () => {
    const lista = await verAmigos(sessaoAntiga(ANA))
    assert.equal(lista.codigo, 'AAAAAAAA')
    assert.deepEqual(lista.amigos.map((p: any) => p.nome), ['Bia'])
    assert.deepEqual(lista.recebidos.map((p: any) => p.nome), ['Caio'])
    assert.equal(await contar('pessoas'), 3)
    // A sessão antiga e um login novo levam à mesma conta.
    const nova = await sessao(codigoDaSteam(ANA))
    assert.equal((await verPerfil(nova)).id, (await verPerfil(sessaoAntiga(ANA))).id)
  })

  it('cria a conta no primeiro login e volta a ela nos próximos', async () => {
    for (const criarCodigo of [
      () => codigoDe('google', 'g1'),
      () => codigoDe('epic', 'e1'),
      () => codigoDoEmail('gil@exemplo.com')
    ]) {
      const primeira = await verPerfil(await sessao(await criarCodigo()))
      await pg.exec(`update public.codigos_email set enviado_em = enviado_em - interval '2 minutes'`)
      const segunda = await verPerfil(await sessao(await criarCodigo()))
      assert.equal(segunda.id, primeira.id)
      assert.equal(primeira.semNome, true)
      assert.equal(primeira.steamId, null)
    }
    assert.equal(await contar('pessoas'), 3)
  })

  it('mostra só os logins configurados', async () => {
    assert.deepEqual((await pedir('GET', '/entrar/opcoes')).corpo, {
      provedores: ['steam', 'google', 'epic', 'email'],
      drive: false,
      humano: null
    })
    const semChaves = criarServidor({ chaveSteam: 'x', segredo: SEGREDO, enderecoPublico: 'https://k.e/api', banco })
    const opcoes = await semChaves.request('/kymera/entrar/opcoes')
    assert.deepEqual(await opcoes.json(), { provedores: ['steam'], drive: false, humano: null })
    for (const provedor of ['google', 'gog', 'email', 'constructor']) {
      const ida = await semChaves.request(`/kymera/entrar?porta=50000&desafio=${DESAFIO}&provedor=${provedor}`)
      assert.equal(ida.status, 400, provedor)
    }
    assert.equal((await semChaves.request('/kymera/email', { method: 'POST', body: '{}' })).status, 503)
  })

  it('recusa o que o provedor não confirma, sem criar conta', async (t) => {
    t.mock.method(console, 'error', () => {})
    assert.equal((await irAoProvedor('google', { code: 'errado' })).volta.status, 400)
    assert.equal((await irAoProvedor('epic', { code: 'errado' })).volta.status, 400)
    // Uma identidade que o Google emitiu para outro aplicativo.
    destinatario = 'outro-app'
    assert.equal((await irAoProvedor('google')).volta.status, 400)
    assert.equal((await app.request('/kymera/entrar/volta?state=falso&code=certo')).status, 400)
    // O estado de um login da Steam não aceita a resposta de outro site.
    const estado = new Selo(SEGREDO).criar('estado', { porta: '50000', desafio: DESAFIO, provedor: 'steam' }, 60)
    assert.equal((await app.request(`/kymera/entrar/volta?state=${estado}&code=certo`)).status, 400)
    const { volta } = await irAoProvedor('google', { error: 'access_denied' })
    assert.equal(volta.headers.get('Location'), 'http://127.0.0.1:50000/?erro=cancelado')
    assert.equal(await contar('pessoas'), 0)
  })

  it('pede ao Google e à Epic só o necessário', async () => {
    assert.equal((await irAoProvedor('google')).site.searchParams.get('scope'), 'openid profile')
    assert.equal((await irAoProvedor('epic')).site.searchParams.get('scope'), 'basic_profile')
  })
})

describe('código por e-mail', () => {
  const conferir = (email: string, numero: string) =>
    pedir('POST', '/email/conferir', { email, numero, desafio: DESAFIO })
  const outro = (numero: string) => String((Number(numero) + 1) % 1_000_000).padStart(6, '0')

  it('vale uma vez, só para aquele e-mail e por 10 minutos', async () => {
    await pedir('POST', '/email', { email: ' Gil@Exemplo.com ' })
    const [email, numero] = enviados[0]!
    assert.equal(email, 'gil@exemplo.com')
    assert.match(numero, /^\d{6}$/)
    assert.equal((await conferir('bia@exemplo.com', numero)).status, 400)
    assert.equal((await conferir(email, outro(numero))).status, 400)
    assert.equal((await conferir(email, `${numero.slice(0, 3)} ${numero.slice(3)}`)).status, 200)
    assert.equal((await conferir(email, numero)).status, 400)

    await pedir('POST', '/email', { email: 'bia@exemplo.com' })
    await pg.exec(`update public.codigos_email set enviado_em = now() - interval '11 minutes'`)
    assert.equal((await conferir('bia@exemplo.com', enviados[1]![1])).status, 400)
  })

  it('para de aceitar depois de 5 tentativas', async () => {
    await pedir('POST', '/email', { email: 'gil@exemplo.com' })
    const numero = enviados[0]![1]
    for (let i = 0; i < 5; i++) assert.equal((await conferir('gil@exemplo.com', outro(numero))).status, 400)
    assert.equal((await conferir('gil@exemplo.com', numero)).status, 400)
  })

  it('limita os envios por pessoa e no dia, e não guarda o número', async () => {
    const mandar = async (email: string) => (await pedir('POST', '/email', { email })).status
    assert.equal(await mandar('gil@exemplo.com'), 200)
    assert.equal(await mandar('gil@exemplo.com'), 429)
    const { rows } = await pg.query('select * from public.codigos_email')
    assert.equal(JSON.stringify(rows).includes(enviados[0]![1]), false)

    await pg.exec(`insert into public.codigos_email (email, resumo, enviado_em)
      select 'gil@exemplo.com', 'x', now() - interval '20 minutes' from generate_series(1, 4);
      update public.codigos_email set enviado_em = now() - interval '20 minutes'`)
    assert.equal(await mandar('gil@exemplo.com'), 429)
    assert.equal(await mandar('bia@exemplo.com'), 200)
    await pg.exec(`insert into public.codigos_email (email, resumo) select 'x' || n, 'x' from generate_series(1, 95) n`)
    assert.match((await pedir('POST', '/email', { email: 'caio@exemplo.com' })).corpo.erro, /limite de e-mails/)
    assert.equal(enviados.length, 2)
  })

  it('avisa quando o e-mail não sai e recusa endereços inválidos', async (t) => {
    t.mock.method(console, 'error', () => {})
    emailFora = true
    assert.equal((await pedir('POST', '/email', { email: 'gil@exemplo.com' })).status, 502)
    for (const email of ['', 'gil', 'gil@x', 'a@b.com, c@d.com', 'a b@c.com', `${'a'.repeat(250)}@b.com`, null]) {
      assert.equal(lerEmail(email), null)
      assert.equal((await pedir('POST', '/email', { email })).status, 400)
    }
  })

  it('manda pelo Resend com a chave só no cabeçalho', async () => {
    const pedidos: [string, RequestInit][] = []
    const falso = (async (url: string, opcoes: RequestInit) => {
      pedidos.push([url, opcoes])
      return Response.json({}, { status: pedidos.length === 1 ? 200 : 403 })
    }) as typeof fetch
    const carteiro = criarCarteiro('chave', 'Kymera <entrar@k.e>', falso)
    await carteiro('gil@exemplo.com', '123456', 'pt')
    const [url, { headers, body }] = pedidos[0]!
    assert.equal(url, 'https://api.resend.com/emails')
    assert.equal(new Headers(headers).get('Authorization'), 'Bearer chave')
    assert.deepEqual(JSON.parse(String(body)).to, ['gil@exemplo.com'])
    assert.equal(String(body).includes('chave'), false)
    assert.match(JSON.parse(String(body)).subject, /é o seu código/)
    await assert.rejects(carteiro('gil@exemplo.com', '123456', 'en'), /resposta 403/)
    assert.equal(JSON.parse(String(pedidos[1]![1].body)).subject, '123456 is your Kymera code')
  })
})

describe('verificação humana', () => {
  /** Turnstile de mentira: o token diz onde foi feito, e cada um vale uma vez. */
  const usados = new Set<string>()
  const turnstile = (async (url: string, { body }: RequestInit) => {
    assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify')
    const { secret, response } = Object.fromEntries(body as URLSearchParams) as Record<string, string>
    assert.equal(secret, 'secreta')
    if (response === 'fora') throw new Error('sem rede')
    if (response === 'erro') return new Response('', { status: 500 })
    const [action, hostname] = response!.split('@')
    if (usados.has(response!)) return Response.json({ success: false, 'error-codes': ['timeout-or-duplicate'] })
    usados.add(response!)
    return Response.json({ success: true, action, hostname })
  }) as typeof fetch
  const comPorteiro = criar(criarPorteiro('secreta', 'kymera.exemplo', turnstile))
  const mandar = (corpo: object) =>
    comPorteiro.request('/kymera/email', { method: 'POST', body: JSON.stringify({ email: 'gil@exemplo.com', ...corpo }) })
  const ir = (mais: string) => comPorteiro.request(`/kymera/entrar?porta=50000&desafio=${DESAFIO}${mais}`)

  beforeEach(() => usados.clear())

  it('só envia o código por e-mail a quem passou, uma vez por verificação', async (t) => {
    t.mock.method(console, 'error', () => {})
    const recusados = ['fora', 'erro', 'entrar@kymera.exemplo', 'email@outro.exemplo', 'x'.repeat(2049), 7]
    for (const humano of recusados) assert.equal((await mandar({ humano })).status, 403, String(humano))
    const semToken = await mandar({})
    assert.equal(semToken.status, 403)
    assert.match(((await semToken.json()) as any).erro, /atualize o Kymera/)
    assert.equal(await contar('codigos_email'), 0)
    assert.equal(enviados.length, 0)

    assert.equal((await mandar({ humano: 'email@kymera.exemplo' })).status, 200)
    assert.equal(enviados.length, 1)
    assert.equal((await mandar({ humano: 'email@kymera.exemplo', email: 'bia@exemplo.com' })).status, 403)
  })

  it('passa pela página de verificação antes de cada provedor, com o mesmo pedido', async (t) => {
    t.mock.method(console, 'error', () => {})
    for (const [mais, provedor] of [['', 'steam'], ['&provedor=google', 'google'], ['&provedor=epic', 'epic']]) {
      usados.clear()
      const ida = new URL((await ir(mais!)).headers.get('Location')!)
      assert.equal(ida.origin + ida.pathname, 'https://kymera.exemplo/verificar')
      assert.deepEqual(Object.fromEntries(ida.searchParams), { porta: '50000', desafio: DESAFIO, provedor })
      const depois = await ir(`${mais}&humano=entrar@kymera.exemplo`)
      assert.equal(depois.status, 302)
      assert.notEqual(new URL(depois.headers.get('Location')!).host, 'kymera.exemplo')
      assert.equal((await ir(`${mais}&humano=entrar@kymera.exemplo`)).status, 403)
    }
    assert.equal((await ir('&humano=email@kymera.exemplo')).status, 403)
    const celular = await comPorteiro.request(`/kymera/entrar?app=android&desafio=${DESAFIO}&provedor=google`)
    assert.equal(new URL(celular.headers.get('Location')!).searchParams.get('app'), 'android')
    // Um pedido que não veio do aplicativo nem chega à verificação.
    assert.equal((await comPorteiro.request('/kymera/entrar')).status, 400)
  })

  it('diz ao aplicativo qual página mostrar', async () => {
    const opcoes = (await (await comPorteiro.request('/kymera/entrar/opcoes')).json()) as any
    assert.equal(opcoes.humano, 'https://kymera.exemplo/verificar?em=app')
  })
})

describe('perfil', () => {
  const JPEG = Buffer.from([0xff, 0xd8, 0xff, ...Array(200).fill(7)])
  const editar = (token: string, mudancas: object) => pedir('PUT', '/eu/perfil', mudancas, token)

  it('guarda nome, descrição, arte e foto, e só muda o que veio', async () => {
    const gil = await sessao(await codigoDe('google', 'g1'))
    assert.partialDeepStrictEqual(await verPerfil(gil), { fotoEscolhida: false, descricao: '', fundo: null, semNome: true })
    const descricao = ` Jogo à noite.\u0000\n\n\n\nSó coop 👩‍💻\u202e `
    assert.equal((await editar(gil, { descricao, fundo: 'steam:100', foto: JPEG.toString('base64') })).status, 200)
    const perfil = await verPerfil(gil)
    assert.partialDeepStrictEqual(perfil, {
      nome: 'Gil', semNome: true, descricao: 'Jogo à noite.\n\nSó coop 👩‍💻', fundo: 'steam:100', fotoEscolhida: true
    })
    await editar(gil, { nome: 'Gigi', fundo: null })
    assert.deepEqual(await verPerfil(gil), { ...perfil, nome: 'Gigi', semNome: false, fundo: null })
    await editar(gil, { descricao: '😀'.repeat(300) })
    assert.equal((await verPerfil(gil)).descricao, '😀'.repeat(190))
  })

  it('entrega a foto só enquanto ela vale', async () => {
    const gil = await sessao(await codigoDe('google', 'g1'))
    const abrir = async () => {
      const { avatar } = await verPerfil(gil)
      return avatar.replace('https://kymera.exemplo/api', '/kymera') as string
    }
    await editar(gil, { foto: JPEG.toString('base64') })
    const primeira = await abrir()
    const resposta = await app.request(primeira)
    assert.deepEqual(Buffer.from(await resposta.arrayBuffer()), JPEG)
    assert.equal(resposta.headers.get('Content-Type'), 'image/jpeg')
    assert.equal(resposta.headers.get('Cache-Control'), 'public, max-age=86400')
    assert.equal(resposta.headers.get('Cross-Origin-Resource-Policy'), 'cross-origin')

    await editar(gil, { foto: Buffer.concat([JPEG, JPEG]).toString('base64') })
    const segunda = await abrir()
    assert.deepEqual([(await app.request(primeira)).status, (await app.request(segunda)).status], [404, 200])
    await pedir('DELETE', '/eu', undefined, gil)
    const sumiu = await app.request(segunda)
    assert.deepEqual([sumiu.status, sumiu.headers.get('Cache-Control')], [404, 'no-store'])
    assert.equal((await app.request('/kymera/foto/x')).status, 404)
  })

  it('recusa o que não serve, sem mudar nada', async () => {
    const gil = await sessao(await codigoDe('google', 'g1'))
    const grande = Buffer.alloc(80 * 1024 + 1, JPEG.subarray(0, 3)).toString('base64')
    for (const ruim of [{ nome: ' ' }, { fundo: 'gog:1' }, { fundo: 7 }, { foto: 'PHN2Zz4=' }, { foto: grande }, { foto: 7 }]) {
      assert.equal((await editar(gil, { descricao: 'Oi', ...ruim })).status, 400, JSON.stringify(ruim).slice(0, 40))
    }
    assert.equal((await verPerfil(gil)).descricao, '')
  })

  it('a Steam não troca a foto enviada, e volta quando a pessoa tira', async () => {
    const [ana, bia] = [sessaoAntiga(ANA), sessaoAntiga(BIA)]
    await ficarAmigos(ana, bia)
    await editar(ana, { foto: JPEG.toString('base64'), descricao: 'Oi!' })
    const { avatar } = await verPerfil(ana)
    assert.match(avatar, /\/foto\//)
    await pg.exec(`update public.pessoas set perfil_em = now() - interval '2 days'`)
    await pedir('POST', '/eu/presenca', { estado: 'online', jogo: null }, ana)
    const [amiga] = (await verAmigos(bia)).amigos
    assert.deepEqual([amiga.avatar, amiga.descricao], [avatar, 'Oi!'])

    await editar(ana, { foto: null })
    assert.equal((await verAmigos(bia)).amigos[0].avatar, `https://a/${ANA}.jpg`)
    assert.partialDeepStrictEqual(await verPerfil(ana), { avatar: `https://a/${ANA}.jpg`, fotoEscolhida: false })
  })
})

describe('uma conta, vários logins', () => {
  it('liga e desliga logins, mas nunca o último', async () => {
    // Quem já usava a Steam liga o Google sem trocar de conta.
    const antiga = sessaoAntiga(ANA)
    const { id } = await verPerfil(antiga)
    const { status, corpo } = await ligar(antiga, await codigoDe('google', 'g1'))
    assert.equal(status, 200)
    assert.deepEqual(await provedores(corpo.token), ['steam', 'google'])
    assert.equal((await verPerfil(await sessao(await codigoDe('google', 'g1')))).id, id)

    const semSteam = await pedir('DELETE', '/eu/logins/steam', undefined, antiga)
    const perfil = await verPerfil(semSteam.corpo.token)
    assert.deepEqual([perfil.id, perfil.steamId, perfil.avatar, perfil.nome], [id, null, null, 'Ana'])
    assert.deepEqual((await pedir('GET', '/eu/jogos', undefined, semSteam.corpo.token)).corpo, { jogos: [] })
    assert.equal((await pedir('GET', '/eu/conquistas/100', undefined, semSteam.corpo.token)).status, 400)
    assert.equal((await pedir('DELETE', '/eu/logins/google', undefined, semSteam.corpo.token)).status, 409)
  })

  it('traz nome e foto ao ligar a Steam, sem trocar um nome escolhido', async () => {
    const gil = await sessao(await codigoDe('google', 'g1'))
    assert.equal((await verPerfil(gil)).nome, 'Gil')
    assert.equal((await pedir('PUT', '/eu/nome', { nome: ' \u200b ' }, gil)).status, 400)
    await pedir('PUT', '/eu/nome', { nome: ` Gigi\u0000 ${'x'.repeat(50)}` }, gil)
    assert.equal((await verPerfil(gil)).nome, `Gigi ${'x'.repeat(27)}`)
    await ligar(gil, codigoDaSteam(ANA))
    const perfil = await verPerfil(gil)
    assert.equal(perfil.nome, `Gigi ${'x'.repeat(27)}`)
    assert.equal(perfil.avatar, `https://a/${ANA}.jpg`)
    assert.equal(perfil.semNome, false)

    const bia = await sessao(await codigoDe('google', 'g2'))
    await ligar(bia, codigoDaSteam(BIA))
    assert.equal((await verAmigos(bia)) && (await verPerfil(bia)).nome, 'Bia')
  })

  it('entra e liga a Steam mesmo quando ela recusa o perfil, que se completa depois', async (t) => {
    t.mock.method(console, 'error', () => {})
    const antes = await verPerfil(await sessao(codigoDaSteam(ANA)))
    const gil = await sessao(await codigoDe('google', 'g1'))
    steamFora = true
    try {
      const ana = await verPerfil(await sessao(codigoDaSteam(ANA)))
      assert.deepEqual([ana.id, ana.nome, ana.avatar], [antes.id, 'Ana', antes.avatar])
      const caio = await sessao(codigoDaSteam(CAIO))
      assert.equal((await verPerfil(caio)).nome, 'Jogador')
      assert.equal((await ligar(gil, codigoDaSteam(BIA))).status, 200)
      steamFora = false
      assert.equal((await verPerfil(caio)).nome, 'Caio')
      assert.equal((await verPerfil(gil)).steamId, BIA)
    } finally {
      steamFora = false
    }
  })

  it('junta duas contas da mesma pessoa só depois de ela confirmar', async () => {
    const [ana, bia, caio] = [sessaoAntiga(ANA), sessaoAntiga(BIA), sessaoAntiga(CAIO)]
    const gil = await sessao(await codigoDe('google', 'g1'))
    // Bia é amiga das duas contas, Caio só da Steam, e as duas contas são amigas entre si.
    await ficarAmigos(ana, bia)
    await ficarAmigos(ana, caio)
    await ficarAmigos(ana, gil)
    await pedir('POST', '/eu/amigos', { codigo: (await verAmigos(bia)).codigo }, gil)

    const recusa = await ligar(gil, codigoDaSteam(ANA))
    assert.equal(recusa.status, 409)
    assert.equal(recusa.corpo.juntar, true)
    assert.equal(await contar('pessoas'), 4)

    const { corpo } = await ligar(gil, codigoDaSteam(ANA), true)
    assert.deepEqual((await provedores(corpo.token)).sort(), ['google', 'steam'])
    const lista = await verAmigos(corpo.token)
    assert.deepEqual(lista.amigos.map((p: any) => p.nome), ['Bia', 'Caio'])
    assert.deepEqual([lista.recebidos, lista.enviados], [[], []])
    assert.equal(await contar('pessoas'), 3)
    assert.equal(await contar('amizades'), 2)
    // A sessão antiga da Steam continua valendo e leva à conta que ficou.
    assert.equal((await verPerfil(ana)).id, (await verPerfil(gil)).id)
  })

  it('não junta contas com logins do mesmo tipo nem troca um login por outro', async () => {
    const ana = await sessao(codigoDaSteam(ANA))
    const gil = await sessao(await codigoDe('google', 'g1'))
    await ligar(gil, codigoDaSteam(BIA))
    const conflito = await ligar(ana, await codigoDe('google', 'g1'), true)
    assert.equal(conflito.status, 409)
    assert.equal(conflito.corpo.juntar, undefined)
    assert.match((await ligar(ana, codigoDaSteam(CAIO))).corpo.erro, /já tem um login/)
    assert.equal(await contar('pessoas'), 2)
  })

  it('só liga com o código de quem começou o login', async () => {
    const ana = sessaoAntiga(ANA)
    const codigo = await codigoDe('google', 'g1')
    assert.equal((await pedir('POST', '/eu/logins', { codigo, verificador: 'outro' }, ana)).status, 400)
    assert.equal((await pedir('POST', '/eu/logins', { codigo, verificador: VERIFICADOR })).status, 401)
    assert.deepEqual(await provedores(ana), ['steam'])
  })

  it('apagar a conta leva os logins e os códigos, e a sessão deixa de valer', async () => {
    const gil = await sessao(await codigoDoEmail('gil@exemplo.com'))
    await pedir('DELETE', '/eu', undefined, gil)
    assert.equal((await pedir('GET', '/eu/perfil', undefined, gil)).status, 401)
    for (const tabela of ['pessoas', 'logins', 'codigos_email']) assert.equal(await contar(tabela), 0, tabela)
  })
})
