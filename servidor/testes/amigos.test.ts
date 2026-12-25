import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { criarBanco } from '../supabase/functions/kymera/banco.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const ANA = '76561197972611401'
const BIA = '76561197972611402'
const CAIO = '76561197972611403'
const NOMES: Record<string, string> = { [ANA]: 'Ana', [BIA]: 'Bia', [CAIO]: 'Caio' }

let steamFora = false
const buscar = (async (entrada: string | URL) => {
  if (steamFora) return new Response('', { status: 503 })
  const id = new URL(entrada).searchParams.get('steamids')!
  return Response.json({ response: { players: [{ personaname: NOMES[id], avatarfull: `https://a/${id}.jpg` }] } })
}) as typeof fetch

const criar = () =>
  criarServidor({ chaveSteam: 'x', segredo: SEGREDO, enderecoPublico: 'https://kymera.exemplo/api', banco, buscar })

function entrar(steamId: string, app = criar()) {
  const token = new Selo(SEGREDO).criar('sessao', { steamId }, 60)
  const pedir = async (method: string, caminho: string, corpo?: unknown) => {
    const resposta = await app.request(`/kymera/eu${caminho}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      ...(corpo !== undefined && { body: JSON.stringify(corpo) })
    })
    return { status: resposta.status, corpo: (await resposta.json()) as any }
  }
  return {
    pedir,
    ver: async (estado = 'online', jogo: unknown = null) =>
      (await pedir('POST', '/presenca', { estado, jogo })).corpo,
    adicionar: (codigo: string) => pedir('POST', '/amigos', { codigo })
  }
}

async function ficarAmigas() {
  const ana = entrar(ANA)
  const bia = entrar(BIA)
  // Quem ainda não estava no banco também pode pedir.
  await ana.adicionar((await bia.ver()).codigo)
  const [pedido] = (await bia.ver()).recebidos
  assert.equal((await bia.pedir('PUT', `/amigos/${pedido.id}`)).status, 200)
  return { ana, bia }
}

describe('amigos', () => {
  before(() => montarBanco())
  after(() => pg.close())
  beforeEach(async () => {
    steamFora = false
    await limparBanco()
  })

  it('pede, aceita e mostra quem está online e jogando', async () => {
    const ana = entrar(ANA)
    const bia = entrar(BIA)
    const { codigo, ...vazia } = await ana.ver()
    assert.match(codigo, /^[2-9A-HJ-NP-Z]{8}$/)
    assert.deepEqual(vazia, { amigos: [], recebidos: [], enviados: [] })

    await bia.ver('online', { nome: 'Farol', appId: '100' })
    const comTraco = `${codigo.slice(0, 4).toLowerCase()}-${codigo.slice(4)} `
    assert.deepEqual((await bia.adicionar(comTraco)).corpo, { resultado: 'enviado' })

    // Antes de aceitar, o pedido só mostra nome e foto.
    const recebida = await ana.ver()
    assert.deepEqual(recebida.amigos, [])
    assert.deepEqual(Object.keys(recebida.recebidos[0]).sort(), ['avatar', 'id', 'nome', 'verificacao'])
    const enviada = await bia.ver('online', { nome: 'Farol', appId: '100' })
    assert.deepEqual(Object.keys(enviada.enviados[0]).sort(), ['avatar', 'id', 'nome', 'verificacao'])

    assert.equal((await ana.pedir('PUT', `/amigos/${recebida.recebidos[0].id}`)).status, 200)
    const [amiga] = (await ana.ver()).amigos
    assert.deepEqual(amiga, {
      id: recebida.recebidos[0].id,
      nome: 'Bia',
      avatar: `https://a/${BIA}.jpg`,
      verificacao: null,
      descricao: '',
      estado: 'online',
      jogo: { nome: 'Farol', appId: '100' },
      musica: null
    })
    assert.equal(JSON.stringify(await ana.ver()).replaceAll('.jpg', '').includes(ANA), false)
  })

  it('o celular lê os amigos sem mudar a situação nem o jogo do computador', async () => {
    const { ana, bia } = await ficarAmigas()
    await bia.ver('online', { nome: 'Farol', appId: '100' })
    const noCelular = await bia.pedir('GET', '/amigos')
    assert.equal(noCelular.status, 200)
    assert.equal(noCelular.corpo.amigos[0].nome, 'Ana')
    const [amiga] = (await ana.ver()).amigos
    assert.equal(amiga.estado, 'online')
    assert.deepEqual(amiga.jogo, { nome: 'Farol', appId: '100' })
  })

  it('mostra o jogo do celular sem perder o do computador', async () => {
    const { ana, bia } = await ficarAmigas()
    const verBia = async () => (await ana.ver()).amigos[0]
    const noCelular = { nome: 'Vila', appId: null, noCelular: true }

    await bia.ver('ausente')
    assert.deepEqual((await bia.pedir('POST', '/celular', { jogo: 'Vila' })).corpo, { invisivel: false })
    await bia.ver('ausente')
    assert.equal((await verBia()).estado, 'online')
    assert.deepEqual((await verBia()).jogo, noCelular)

    await bia.ver('online', { nome: 'Farol', appId: '100' })
    assert.deepEqual((await verBia()).jogo, { nome: 'Farol', appId: '100' })
    await bia.ver('online')
    assert.deepEqual((await verBia()).jogo, noCelular)

    await bia.pedir('POST', '/celular', { jogo: null })
    assert.equal((await verBia()).jogo, null)
  })

  it('mostra aos amigos a música do computador e a do celular, sem uma apagar a outra', async () => {
    const { ana, bia } = await ficarAmigas()
    const musicaDaBia = async () => (await ana.ver()).amigos[0].musica
    const mare = { nome: 'Maré', artista: 'Os Faróis', faixa: 'a1B2c3D4e5F6g7H8i9J0k1' }
    const noPc = (musica: unknown, resto = {}) => bia.pedir('POST', '/presenca', { estado: 'online', jogo: null, musica, ...resto })

    assert.equal(await musicaDaBia(), null)
    await noPc(mare)
    assert.deepEqual(await musicaDaBia(), mare)
    // Um aplicativo sem a opção ligada não fala da música.
    await bia.ver()
    assert.deepEqual(await musicaDaBia(), mare)
    await noPc(null)
    assert.equal(await musicaDaBia(), null)

    const vila = { nome: 'Vila', artista: 'Ana & Rio', faixa: 'spotify:track:x' }
    assert.deepEqual((await bia.pedir('POST', '/musica', { musica: vila, segundos: 90 })).corpo, { invisivel: false })
    await noPc(null)
    assert.deepEqual(await musicaDaBia(), { ...vila, faixa: null })
    await bia.pedir('POST', '/musica', { musica: null })
    assert.equal(await musicaDaBia(), null)

    // Sem o artista, é um anúncio.
    await noPc({ nome: 'Anúncio' })
    assert.equal(await musicaDaBia(), null)
  })

  it('esquece a música quando o tempo dela acaba', async () => {
    const { ana, bia } = await ficarAmigas()
    await bia.pedir('POST', '/musica', { musica: { nome: 'Maré', artista: 'Os Faróis' }, segundos: 200 })
    assert.equal((await ana.ver()).amigos[0].musica.nome, 'Maré')
    await pg.query("update public.pessoas set musica_ate = musica_ate - interval '201 seconds'")
    assert.equal((await ana.ver()).amigos[0].musica, null)
  })

  it('invisível esconde a música, e fechar o Kymera no computador não esconde a do celular', async () => {
    const { ana, bia } = await ficarAmigas()
    const musica = { nome: 'Maré', artista: 'Os Faróis' }
    const verBia = async () => (await ana.ver()).amigos[0]
    await bia.pedir('POST', '/musica', { musica })
    await bia.ver('invisivel')
    assert.equal((await verBia()).musica, null)
    assert.deepEqual((await bia.pedir('POST', '/musica', { musica })).corpo, { invisivel: true })
    assert.equal((await verBia()).musica, null)

    await bia.ver()
    await bia.pedir('POST', '/musica', { musica })
    await bia.pedir('POST', '/presenca', { estado: 'invisivel', jogo: null, musica: null, saindo: true })
    assert.equal((await verBia()).estado, 'offline')
    assert.equal((await verBia()).musica.nome, 'Maré')
    assert.deepEqual((await bia.pedir('POST', '/celular', { jogo: 'Vila' })).corpo, { invisivel: false })
  })

  it('invisível no computador também esconde o jogo do celular', async () => {
    const { ana, bia } = await ficarAmigas()
    await bia.pedir('POST', '/celular', { jogo: 'Vila' })
    await bia.ver('invisivel')
    assert.deepEqual((await bia.pedir('POST', '/celular', { jogo: 'Vila' })).corpo, { invisivel: true })
    const [amiga] = (await ana.ver()).amigos
    assert.equal(amiga.estado, 'offline')
    assert.equal(amiga.jogo, null)
  })

  it('só quem recebeu o pedido aceita, e ninguém mexe na amizade dos outros', async () => {
    const [ana, bia, caio] = [entrar(ANA), entrar(BIA), entrar(CAIO)]
    await ana.ver()
    await caio.ver()
    await ana.adicionar((await bia.ver()).codigo)
    const idBia = (await ana.ver()).enviados[0].id
    const idAna = (await bia.ver()).recebidos[0].id
    assert.equal((await ana.pedir('PUT', `/amigos/${idBia}`)).status, 404)
    assert.equal((await caio.pedir('PUT', `/amigos/${idAna}`)).status, 404)
    await caio.pedir('DELETE', `/amigos/${idAna}`)
    assert.equal((await bia.ver()).recebidos.length, 1)
    assert.deepEqual((await caio.ver()).recebidos, [])
    assert.equal((await bia.pedir('PUT', '/amigos/1')).status, 404)
  })

  it('dois pedidos cruzados viram amizade, sem repetir', async () => {
    const { ana, bia } = await ficarAmigas()
    const { codigo } = await bia.ver()
    assert.match((await ana.adicionar(codigo)).corpo.erro, /já são amigos/)
    await ana.pedir('DELETE', `/amigos/${(await ana.ver()).amigos[0].id}`)
    assert.deepEqual((await bia.ver()).amigos, [])

    assert.equal((await ana.adicionar(codigo)).corpo.resultado, 'enviado')
    assert.equal((await ana.adicionar(codigo)).corpo.resultado, 'enviado')
    assert.equal((await bia.adicionar((await ana.ver()).codigo)).corpo.resultado, 'aceito')
    assert.equal((await ana.ver()).amigos.length, 1)
  })

  it('recusa o próprio código e um que não existe', async () => {
    const ana = entrar(ANA)
    assert.match((await ana.adicionar((await ana.ver()).codigo)).corpo.erro, /é o seu/)
    for (const codigo of ['ZZZZZZZZ', '', "' or 1=1"]) assert.equal((await ana.adicionar(codigo)).status, 400)
  })

  it('esconde quem está invisível, quem sumiu e o jogo de quem fechou', async () => {
    const { ana, bia } = await ficarAmigas()
    const jogo = { nome: 'Farol', appId: '100' }
    const amiga = async () => {
      const { estado, jogo } = (await ana.ver()).amigos[0]
      return { estado, jogo }
    }
    await bia.ver('ausente')
    assert.deepEqual(await amiga(), { estado: 'ausente', jogo: null })
    await bia.ver('invisivel', jogo)
    assert.deepEqual(await amiga(), { estado: 'offline', jogo: null })
    const { rows } = await pg.query(`select jogo, visto_em from public.pessoas where nome = 'Bia'`)
    assert.deepEqual(rows, [{ jogo: null, visto_em: null }])

    await bia.ver('online', jogo)
    await pg.exec(`update public.pessoas set visto_em = now() - interval '8 minutes' where nome = 'Bia'`)
    assert.deepEqual(await amiga(), { estado: 'offline', jogo: null })
  })

  it('limpa o nome do jogo e recusa uma situação inválida', async () => {
    const { ana, bia } = await ficarAmigas()
    await bia.ver('online', { nome: `\u0000 ${'á'.repeat(300)}`, appId: '1; drop' })
    assert.deepEqual((await ana.ver()).amigos[0].jogo, { nome: 'á'.repeat(120), appId: null })
    assert.equal((await bia.pedir('POST', '/presenca', { estado: 'chefe' })).status, 400)
  })

  it('trocar o código invalida o antigo', async () => {
    const [ana, bia] = [entrar(ANA), entrar(BIA)]
    await ana.ver()
    const { codigo } = await bia.ver()
    await bia.pedir('POST', '/codigo')
    assert.equal((await ana.adicionar(codigo)).status, 400)
    assert.equal((await ana.adicionar((await bia.ver()).codigo)).status, 200)
  })

  it('atualiza nome e foto uma vez por dia, mesmo se a Steam falhar', async (t) => {
    t.mock.method(console, 'error', () => {})
    const { ana } = await ficarAmigas()
    await pg.exec(`update public.pessoas set nome = 'Antiga', perfil_em = now() - interval '2 days'`)
    steamFora = true
    assert.equal((await entrar(BIA).ver()).amigos.length, 1)
    steamFora = false
    await entrar(BIA).ver()
    assert.equal((await ana.ver()).amigos[0].nome, 'Bia')
  })

  it('apaga a pessoa e as amizades dela', async () => {
    const { ana, bia } = await ficarAmigas()
    assert.equal((await bia.pedir('DELETE', '')).status, 200)
    assert.deepEqual((await ana.ver()).amigos, [])
    const { rows } = await pg.query('select provedor, sujeito from public.logins')
    assert.deepEqual(rows, [{ provedor: 'steam', sujeito: ANA }])
  })

  it('exige a sessão em todas as rotas', async () => {
    const app = criar()
    for (const [method, caminho] of [
      ['POST', '/presenca'], ['POST', '/amigos'], ['PUT', '/amigos/x'],
      ['DELETE', '/amigos/x'], ['POST', '/codigo'], ['DELETE', '']
    ]) {
      assert.equal((await app.request(`/kymera/eu${caminho}`, { method })).status, 401, `${method} ${caminho}`)
    }
  })

  it('não deixa ninguém chegar ao banco pela internet', async () => {
    await ficarAmigas()
    await pg.exec('reset role')
    const { rows } = await pg.query<{ nome: string }>(`
      select p.oid::regprocedure::text as nome from pg_proc p, unnest(array['anon', 'authenticated']) papel
      where p.pronamespace = 'public'::regnamespace and has_function_privilege(papel, p.oid, 'execute')
      union all
      select c.relname from pg_class c, unnest(array['anon', 'authenticated']) papel
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        and (not c.relrowsecurity or has_table_privilege(papel, c.oid, 'select, insert, update, delete'))`)
    assert.deepEqual(rows, [])
    await pg.exec('set role anon')
    await assert.rejects(pg.query('select * from public.pessoas'), /permission denied/)
    await assert.rejects(pg.query(`select public.listar_amigos(gen_random_uuid())`), /permission denied/)
  })
})

it('chama o banco do Supabase com a chave só no cabeçalho', async () => {
  const pedidos: [string, RequestInit][] = []
  const falso = (async (url: string, opcoes: RequestInit) => {
    pedidos.push([url, opcoes])
    return pedidos.length === 1 ? Response.json('enviado') : new Response(null, { status: 204 })
  }) as typeof fetch
  const chamar = criarBanco('https://banco.exemplo', 'chave', falso)
  assert.equal(await chamar('pedir_amizade', { p_eu: ANA }), 'enviado')
  assert.equal(await chamar('apagar_pessoa', { p_eu: ANA }), null)
  assert.equal(pedidos[0]![0], 'https://banco.exemplo/rest/v1/rpc/pedir_amizade')
  assert.equal(new Headers(pedidos[0]![1].headers).get('apikey'), 'chave')
  const quebrado = criarBanco('https://x', 'chave', (async () => new Response('não', { status: 500 })) as typeof fetch)
  await assert.rejects(quebrado('x', {}), /resposta 500/)
})
