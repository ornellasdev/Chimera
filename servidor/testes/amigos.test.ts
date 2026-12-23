import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { after, before, beforeEach, describe, it } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { criarBanco, type Banco } from '../supabase/functions/kymera/banco.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const ANA = '76561197972611401'
const BIA = '76561197972611402'
const CAIO = '76561197972611403'
const NOMES: Record<string, string> = { [ANA]: 'Ana', [BIA]: 'Bia', [CAIO]: 'Caio' }

const pg = new PGlite()

/** Banco de verdade, na memória, com o mesmo papel que o Supabase usa para a chave secreta. */
const banco: Banco = async (funcao, parametros) => {
  const nomes = Object.keys(parametros)
  const lista = nomes.map((nome, i) => `${nome} => $${i + 1}`).join(', ')
  const { rows } = await pg.query<{ r: unknown }>(`select public.${funcao}(${lista}) as r`, Object.values(parametros))
  return rows[0]?.r || null
}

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
  before(async () => {
    // Como no Supabase, o que nasce em `public` já vem aberto para todos os papéis.
    await pg.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
      alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`)
    const pasta = new URL('../supabase/migrations/', import.meta.url)
    for (const arquivo of readdirSync(pasta).sort()) await pg.exec(readFileSync(new URL(arquivo, pasta), 'utf8'))
  })
  after(() => pg.close())
  beforeEach(async () => {
    steamFora = false
    await pg.exec('reset role; truncate public.pessoas cascade; set role service_role')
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
    assert.deepEqual(Object.keys(recebida.recebidos[0]).sort(), ['avatar', 'id', 'nome'])
    const enviada = await bia.ver('online', { nome: 'Farol', appId: '100' })
    assert.deepEqual(Object.keys(enviada.enviados[0]).sort(), ['avatar', 'id', 'nome'])

    assert.equal((await ana.pedir('PUT', `/amigos/${recebida.recebidos[0].id}`)).status, 200)
    const [amiga] = (await ana.ver()).amigos
    assert.deepEqual(amiga, {
      id: recebida.recebidos[0].id,
      nome: 'Bia',
      avatar: `https://a/${BIA}.jpg`,
      estado: 'online',
      jogo: { nome: 'Farol', appId: '100' }
    })
    assert.equal(JSON.stringify(await ana.ver()).replaceAll('.jpg', '').includes(ANA), false)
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
    const { rows } = await pg.query(`select jogo, visto_em from public.pessoas where steam_id = '${BIA}'`)
    assert.deepEqual(rows, [{ jogo: null, visto_em: null }])

    await bia.ver('online', jogo)
    await pg.exec(`update public.pessoas set visto_em = now() - interval '8 minutes' where steam_id = '${BIA}'`)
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
    const { rows } = await pg.query('select steam_id from public.pessoas')
    assert.deepEqual(rows, [{ steam_id: ANA }])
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
    await assert.rejects(pg.query(`select public.listar_amigos('${ANA}')`), /permission denied/)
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
