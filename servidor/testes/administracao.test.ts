import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import type { Aviso } from '../supabase/functions/kymera/conversas.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const VERIFICADOR = 'v'.repeat(43)
const DESAFIO = createHash('sha256').update(VERIFICADOR).digest('base64url')
const CARA = { nome: 'Os Faróis', simbolo: 'gato', cor: 'roxo' }
const NOMES: Record<string, string> = { 1: 'Ana', 2: 'Bia', 3: 'Caio' }

let toques: Aviso[] = []
const app = criarServidor({
  chaveSteam: 'x',
  segredo: SEGREDO,
  enderecoPublico: 'https://kymera.exemplo/api',
  banco,
  buscar: (async (entrada: string | URL) => {
    const id = new URL(entrada).searchParams.get('steamids')!
    return Response.json({ response: { players: [{ personaname: NOMES[id.at(-1)!], avatarfull: 'https://a/a.jpg' }] } })
  }) as typeof fetch,
  campainha: { endereco: 'wss://b', chave: 'publica', tocar: async (avisos) => void toques.push(...avisos) }
})

const pedir = async (token: string, method: string, caminho: string, corpo?: unknown) => {
  const resposta = await app.request(`/kymera${caminho}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
    ...(corpo !== undefined && { body: JSON.stringify(corpo) })
  })
  return { status: resposta.status, corpo: (await resposta.json()) as any }
}
const codigo = (provedor: string, sujeito: string) =>
  new Selo(SEGREDO).criar('codigo', { provedor, sujeito, desafio: DESAFIO }, 60)
const entrar = (provedor: string, sujeito: string) =>
  pedir('', 'POST', '/sessao', { codigo: codigo(provedor, sujeito), verificador: VERIFICADOR })
const steam = (n: number) => `7656119797261140${n}`
/** Só quem mexe no banco pelo painel do Supabase. */
const noPainel = (sql: string) => pg.exec(`reset role; ${sql}; set role service_role`)

interface Pessoa {
  id: string
  token: string
  eu(method: string, caminho: string, corpo?: unknown): ReturnType<typeof pedir>
  perfil(): Promise<any>
}
async function pessoa(provedor: string, sujeito: string): Promise<Pessoa> {
  const { token } = (await entrar(provedor, sujeito)).corpo
  const eu: Pessoa['eu'] = (method, caminho, corpo) => pedir(token, method, `/eu${caminho}`, corpo)
  const perfil = async () => (await eu('GET', '/perfil')).corpo
  return { token, eu, perfil, id: (await perfil()).id }
}

describe('administração', () => {
  let ana: Pessoa, bia: Pessoa, caio: Pessoa
  let servidor = ''

  before(() => montarBanco())
  after(() => pg.close())
  beforeEach(async () => {
    await limparBanco()
    await noPainel('truncate public.servidores cascade')
    ana = await pessoa('steam', steam(1))
    bia = await pessoa('steam', steam(2))
    caio = await pessoa('steam', steam(3))
    await noPainel(`update public.pessoas set administra = true where id = '${ana.id}'`)
    servidor = (await bia.eu('POST', '/servidores', CARA)).corpo.id
    const { convite } = (await bia.eu('POST', `/servidores/${servidor}/convite`)).corpo
    await caio.eu('POST', '/convites', { convite })
    toques = []
  })

  it('recusa todas as rotas para quem não administra, até para o dono do servidor', async () => {
    const rotas = [
      ['GET', '/admin/resumo'],
      ['GET', '/admin/pessoas'],
      ['PUT', `/admin/pessoas/${bia.id}/assinatura`, { plano: 'pro', dias: null }],
      ['PUT', `/admin/pessoas/${bia.id}/selo`, { nome: 'Bia', verificacao: 'staff' }],
      ['PUT', `/admin/pessoas/${caio.id}/suspensao`, { suspensa: true }],
      ['DELETE', `/admin/pessoas/${caio.id}`],
      ['GET', '/admin/servidores'],
      ['GET', `/admin/servidores/${servidor}/membros`],
      ['PUT', `/admin/servidores/${servidor}/selo`, { nome: CARA.nome, selo: 'oficial' }],
      ['PUT', `/admin/servidores/${servidor}/dono`, { pessoa: caio.id }],
      ['DELETE', `/admin/servidores/${servidor}/membros/${caio.id}`],
      ['GET', '/admin/denuncias'],
      ['GET', `/admin/denuncias/${servidor}`],
      ['PUT', `/admin/denuncias/${servidor}/decisao`, { decisao: 'remover', explicacao: 'x' }],
      ['DELETE', `/admin/servidores/${servidor}`]
    ] as const
    // Uma rota nova precisa entrar nesta lista.
    const existentes = app.routes.filter((r) => r.path.startsWith('/kymera/eu/admin/') && r.method !== 'ALL')
    assert.equal(rotas.length, new Set(existentes.map((r) => `${r.method} ${r.path}`)).size)
    for (const [method, caminho, corpo] of rotas) {
      assert.equal((await bia.eu(method, caminho, corpo)).status, 403, `${method} ${caminho}`)
      assert.equal((await pedir('', method, `/eu${caminho}`, corpo)).status, 401, `${method} ${caminho}`)
    }
    assert.deepEqual([(await bia.perfil()).assinatura, (await bia.perfil()).verificacao], [null, null])
    assert.equal((await caio.perfil()).nome, 'Caio')
    assert.equal((await bia.eu('GET', '/servidores')).corpo.servidores.length, 1)
  })

  it('ninguém ganha o papel pelo aplicativo, e só uma conta o tem', async () => {
    await bia.eu('PUT', '/perfil', { nome: 'Bia', administra: true, verificacao: 'staff', assinatura: { plano: 'pro', ate: null } })
    const { administra, assinatura, verificacao } = await bia.perfil()
    assert.deepEqual([administra, assinatura, verificacao], [false, null, null])
    await assert.rejects(noPainel(`update public.pessoas set administra = true where id = '${bia.id}'`))
    await pg.exec('set role service_role')
    assert.deepEqual([(await ana.perfil()).administra, (await ana.perfil()).assinatura], [true, { plano: 'pro', ate: null }])
  })

  it('dá, troca e tira a assinatura, que vence sozinha', async () => {
    const assinar = (id: string, corpo: unknown) => ana.eu('PUT', `/admin/pessoas/${id}/assinatura`, corpo)
    assert.equal((await assinar(bia.id, { plano: 'plus', dias: 30 })).status, 200)
    const { plano, ate } = (await bia.perfil()).assinatura
    assert.equal(plano, 'plus')
    assert.ok(Math.abs(Date.parse(ate) - Date.now() - 30 * 86_400_000) < 60_000)
    assert.equal((await ana.eu('GET', '/admin/resumo')).corpo.assinantes, 1)

    await assinar(bia.id, { plano: 'pro', dias: null })
    assert.deepEqual((await bia.perfil()).assinatura, { plano: 'pro', ate: null })
    await assinar(bia.id, { plano: 'lite', dias: 7 })
    await noPainel('update public.assinaturas set ate = now()')
    assert.equal((await bia.perfil()).assinatura, null)
    assert.equal((await ana.eu('GET', '/admin/resumo')).corpo.assinantes, 0)
    await assinar(bia.id, { plano: 'lite', dias: 7 })
    await assinar(bia.id, { plano: null })
    assert.equal((await bia.perfil()).assinatura, null)

    for (const corpo of [null, {}, { plano: 'ouro', dias: 1 }, { plano: 'pro' }, { plano: 'pro', dias: 0 }, { plano: 'pro', dias: 1.5 }]) {
      assert.equal((await assinar(bia.id, corpo)).status, 400, JSON.stringify(corpo))
    }
    assert.equal((await assinar(randomUUID(), { plano: 'pro', dias: 1 })).status, 404)
    assert.equal((await assinar('x', { plano: 'pro', dias: 1 })).status, 404)
  })

  it('encontra pessoas e servidores sem mostrar e-mail nem mensagens', async () => {
    const buscar = async (texto: string) =>
      (await ana.eu('GET', `/admin/pessoas?busca=${encodeURIComponent(texto)}`)).corpo.pessoas.map((p: any) => p.nome)
    assert.deepEqual(await buscar(''), ['Caio', 'Bia', 'Ana'])
    assert.deepEqual(await buscar('bI'), ['Bia'])
    assert.deepEqual(await buscar('%'), [])
    const { codigo } = (await caio.eu('POST', '/presenca', { estado: 'online' })).corpo
    assert.deepEqual(await buscar(`${codigo.slice(0, 4)}-${codigo.slice(4)}`.toLowerCase()), ['Caio'])
    const { total, pessoas } = (await ana.eu('GET', '/admin/pessoas')).corpo
    assert.equal(total, 3)
    assert.deepEqual(Object.keys(pessoas[0]).sort(), [
      'administra', 'assinatura', 'avatar', 'codigo', 'criadaEm', 'id', 'logins', 'nome', 'seloPausado', 'suspensa', 'suspensaAte', 'verificacao'
    ])
    assert.deepEqual(pessoas[0].logins, ['steam'])

    const { servidores } = (await ana.eu('GET', '/admin/servidores?busca=bia')).corpo
    assert.deepEqual({ ...servidores[0], criadoEm: '' }, { id: servidor, ...CARA, criadoEm: '', dono: 'Bia', pessoas: 2, selo: null, seloPausado: null })
    assert.equal((await ana.eu('GET', '/admin/servidores?busca=nada')).corpo.total, 0)
    // Administrar não abre os canais.
    const { canais } = (await bia.eu('GET', '/servidores')).corpo.servidores[0]
    assert.equal((await ana.eu('GET', `/canais/${canais[0].id}/mensagens`)).status, 404)
  })

  it('suspende na hora, sai da chamada e não deixa entrar até reativar', async () => {
    const suspender = (id: string, suspensa: unknown) => ana.eu('PUT', `/admin/pessoas/${id}/suspensao`, { suspensa })
    const sala = (await bia.eu('GET', '/servidores')).corpo.servidores[0].canais[1].id
    await caio.eu('POST', '/voz/entrar', { canal: sala })
    toques = []
    assert.equal((await suspender(caio.id, true)).status, 200)
    assert.deepEqual(toques.find((t) => t.dados.tipo === 'voz')?.dados.pessoas, [])
    assert.ok(toques.some((t) => t.dados.tipo === 'servidores'), 'o aplicativo da pessoa é chamado')

    for (const [method, caminho] of [['GET', '/perfil'], ['GET', '/servidores'], ['DELETE', '']] as const) {
      const { status, corpo } = await caio.eu(method, caminho)
      assert.equal(status, 401)
      assert.match(corpo.erro, /suspensa/)
    }
    const { status, corpo } = await entrar('steam', steam(3))
    assert.deepEqual([status, corpo.token], [403, undefined])
    assert.match(corpo.erro, /suspensa/)
    // Trazer a conta suspensa para uma nova não escapa da suspensão.
    const nova = await pessoa('email', 'caio@exemplo.com')
    await nova.eu('POST', '/logins', { codigo: codigo('steam', steam(3)), verificador: VERIFICADOR, juntar: true })
    assert.equal((await nova.eu('GET', '/perfil')).status, 401)

    assert.equal((await suspender(nova.id, false)).status, 200)
    assert.equal((await entrar('steam', steam(3))).status, 200)
    assert.equal((await suspender(ana.id, true)).status, 404, 'quem administra não se suspende')
    assert.equal((await suspender(bia.id, 'sim')).status, 400)
  })

  it('apaga outras contas, mas nunca a que administra', async () => {
    assert.equal((await ana.eu('DELETE', `/admin/pessoas/${bia.id}`)).status, 200)
    assert.equal((await bia.eu('GET', '/perfil')).status, 401)
    // O servidor fica com quem sobrou, como quando a própria pessoa apaga a conta.
    assert.equal((await caio.eu('GET', '/servidores')).corpo.servidores[0].papel, 'dono')
    for (const id of [ana.id, ana.id.toUpperCase()]) assert.equal((await ana.eu('DELETE', `/admin/pessoas/${id}`)).status, 404)
    assert.equal((await ana.eu('DELETE', '')).status, 409)
    assert.equal((await ana.perfil()).administra, true)
  })

  it('cuida de qualquer servidor sem precisar entrar nele', async () => {
    const membros = async () =>
      (await ana.eu('GET', `/admin/servidores/${servidor}/membros`)).corpo.membros.map((m: any) => [m.nome, m.papel])
    const remover = (id: string) => ana.eu('DELETE', `/admin/servidores/${servidor}/membros/${id}`)
    assert.deepEqual(await membros(), [['Bia', 'dono'], ['Caio', 'membro']])
    assert.equal((await remover(bia.id)).status, 400)
    const passar = (id: unknown) => ana.eu('PUT', `/admin/servidores/${servidor}/dono`, { pessoa: id })
    for (const id of [ana.id, bia.id, 'x', undefined]) assert.equal((await passar(id)).status, 400)
    assert.equal((await passar(caio.id)).status, 200)
    assert.deepEqual(await membros(), [['Caio', 'dono'], ['Bia', 'moderador']])
    assert.equal((await remover(bia.id)).status, 200)
    assert.equal((await remover(bia.id)).status, 404)
    assert.deepEqual(await membros(), [['Caio', 'dono']])
    assert.deepEqual((await ana.eu('GET', '/servidores')).corpo.servidores, [])

    toques = []
    assert.equal((await ana.eu('DELETE', `/admin/servidores/${servidor}`)).status, 200)
    assert.equal(toques.filter((t) => t.dados.tipo === 'servidor').length, 1)
    assert.deepEqual((await caio.eu('GET', '/servidores')).corpo.servidores, [])
    for (const id of [servidor, 'x']) assert.equal((await ana.eu('DELETE', `/admin/servidores/${id}`)).status, 404)
  })

  it('o selo aparece para todos ao lado do nome, em cada lugar', async () => {
    const verificar = (id: string, nome: string, verificacao: unknown) => ana.eu('PUT', `/admin/pessoas/${id}/selo`, { nome, verificacao })
    assert.equal((await verificar(bia.id, 'Bia', 'criador')).status, 200)
    assert.equal((await bia.perfil()).verificacao, 'criador')
    const { canais } = (await bia.eu('GET', '/servidores')).corpo.servidores[0]
    await bia.eu('POST', `/canais/${canais[0].id}/mensagens`, { texto: 'Oi!', chave: randomUUID() })
    await bia.eu('POST', '/voz/entrar', { canal: canais[1].id })
    const { codigo: daBia } = (await bia.eu('POST', '/presenca', { estado: 'online' })).corpo
    await caio.eu('POST', '/amigos', { codigo: daBia })
    const selo = (p: any) => [p.nome, p.verificacao]
    assert.deepEqual(selo((await caio.eu('GET', '/amigos')).corpo.enviados[0]), ['Bia', 'criador'])
    await bia.eu('PUT', `/amigos/${caio.id}`)
    assert.deepEqual(selo((await caio.eu('GET', '/amigos')).corpo.amigos[0]), ['Bia', 'criador'])
    assert.deepEqual((await caio.eu('GET', `/servidores/${servidor}/membros`)).corpo.membros.map(selo), [['Bia', 'criador'], ['Caio', null]])
    assert.deepEqual(selo((await caio.eu('GET', `/canais/${canais[0].id}/mensagens`)).corpo.mensagens[0].autor), ['Bia', 'criador'])
    const sala = (await caio.eu('GET', '/servidores')).corpo.servidores[0].canais[1]
    assert.deepEqual(sala.pessoas.map(selo), [['Bia', 'criador']])
    await bia.eu('PUT', '/jogos/620/analise', { recomenda: true, texto: 'Muito bom.', spoiler: false, segundos: 60 })
    assert.deepEqual(selo((await caio.eu('GET', '/jogos/620/analises')).corpo.analises[0].autor), ['Bia', 'criador'])

    for (const corpo of ['ouro', undefined, 1]) assert.equal((await verificar(bia.id, 'Bia', corpo)).status, 400)
    assert.equal((await verificar(randomUUID(), 'Bia', 'staff')).status, 409)
    assert.equal((await verificar(bia.id, 'Bia', null)).status, 200)
    assert.equal((await bia.perfil()).verificacao, null)
  })

  it('com outro nome, o selo para até a administração confirmar', async () => {
    const verificar = (nome: string) => ana.eu('PUT', `/admin/pessoas/${bia.id}/selo`, { nome, verificacao: 'personalidade' })
    const naLista = async () => (await ana.eu('GET', '/admin/pessoas?selo=1')).corpo.pessoas
    assert.deepEqual(await naLista(), [])
    await verificar('Bia')
    await bia.eu('PUT', '/perfil', { nome: 'Staff da Kymera' })
    assert.equal((await bia.perfil()).verificacao, null)
    const [parado, ...outros] = await naLista()
    assert.deepEqual([parado.verificacao, parado.seloPausado, outros], [null, { verificacao: 'personalidade', nome: 'Bia' }, []])
    // A tela da administração ainda mostrava o nome antigo.
    assert.equal((await verificar('Bia')).status, 409)
    await bia.eu('PUT', '/perfil', { nome: 'Bia' })
    assert.equal((await bia.perfil()).verificacao, 'personalidade')
    await bia.eu('PUT', '/perfil', { nome: 'Bia Joga' })
    assert.equal((await verificar('Bia Joga')).status, 200)
    assert.equal((await bia.perfil()).verificacao, 'personalidade')
    assert.equal((await ana.eu('GET', '/admin/resumo')).corpo.verificadas, 1)
  })

  it('dá os selos de comunidade e de oficial a um servidor, também no convite, até ele mudar de nome', async () => {
    const selar = (nome: string, selo: unknown) => ana.eu('PUT', `/admin/servidores/${servidor}/selo`, { nome, selo })
    const visto = async () => {
      const { selo, oficial } = (await caio.eu('GET', '/servidores')).corpo.servidores[0]
      return [selo, oficial]
    }
    assert.deepEqual(await visto(), [null, false])
    for (const selo of ['criador', undefined, true]) assert.equal((await selar(CARA.nome, selo)).status, 400)
    assert.equal((await selar('Outro', 'oficial')).status, 409)
    toques = []
    assert.equal((await selar(CARA.nome, 'comunidade')).status, 200)
    assert.ok(toques.some((t) => t.dados.tipo === 'servidor'), 'quem está no servidor vê na hora')
    assert.deepEqual(await visto(), ['comunidade', false])
    assert.equal((await selar(CARA.nome, 'oficial')).status, 200)
    assert.deepEqual(await visto(), ['oficial', true])
    const { convite } = (await bia.eu('POST', `/servidores/${servidor}/convite`)).corpo
    const noConvite = (await ana.eu('GET', `/convites/${convite}`)).corpo.convite
    assert.deepEqual([noConvite.selo, noConvite.oficial], ['oficial', true])

    await bia.eu('PUT', `/servidores/${servidor}`, { ...CARA, nome: 'Loja da Steam' })
    assert.deepEqual(await visto(), [null, false])
    const { servidores } = (await ana.eu('GET', '/admin/servidores?selo=1')).corpo
    assert.deepEqual([servidores[0].selo, servidores[0].seloPausado], [null, { selo: 'oficial', nome: CARA.nome }])
    assert.equal((await selar('Loja da Steam', null)).status, 200)
    assert.equal((await ana.eu('GET', '/admin/servidores?selo=1')).corpo.total, 0)
  })

  it('o selo de identidade só aparece em quem não tem outro, e ninguém o dá pelo aplicativo', async () => {
    const verificar = (verificacao: unknown) => ana.eu('PUT', `/admin/pessoas/${bia.id}/selo`, { nome: 'Bia', verificacao })
    assert.equal((await verificar('identidade')).status, 400)
    await noPainel(`update public.pessoas set identidade_verificada = true where id = '${bia.id}'`)
    assert.equal((await bia.perfil()).verificacao, 'identidade')
    for (const selo of ['criador', 'personalidade', 'parceiro', 'staff']) {
      assert.equal((await verificar(selo)).status, 200)
      assert.equal((await bia.perfil()).verificacao, selo)
    }
    // Com outro nome, o que a administração confirmou para. A identidade é da pessoa, e não do nome.
    await bia.eu('PUT', '/perfil', { nome: 'Bia Joga' })
    assert.equal((await bia.perfil()).verificacao, 'identidade')
    assert.equal((await ana.eu('PUT', `/admin/pessoas/${bia.id}/selo`, { nome: 'Bia Joga', verificacao: null })).status, 200)
    const outra = await pessoa('email', 'bia@exemplo.com')
    await outra.eu('POST', '/logins', { codigo: codigo('steam', steam(2)), verificador: VERIFICADOR, juntar: true })
    assert.equal((await outra.perfil()).verificacao, 'identidade')
  })

  it('juntar contas leva o selo, que só vale com o nome confirmado', async () => {
    await ana.eu('PUT', `/admin/pessoas/${bia.id}/selo`, { nome: 'Bia', verificacao: 'criador' })
    const outra = await pessoa('email', 'bia@exemplo.com')
    await outra.eu('PUT', '/perfil', { nome: 'Beatriz' })
    await outra.eu('POST', '/logins', { codigo: codigo('steam', steam(2)), verificador: VERIFICADOR, juntar: true })
    assert.equal((await outra.perfil()).verificacao, null)
    await outra.eu('PUT', '/perfil', { nome: 'Bia' })
    assert.equal((await outra.perfil()).verificacao, 'criador')
  })

  it('juntar contas leva o papel e a melhor assinatura', async () => {
    const nova = await pessoa('email', 'ana@exemplo.com')
    await nova.eu('POST', '/logins', { codigo: codigo('steam', steam(1)), verificador: VERIFICADOR, juntar: true })
    assert.equal((await nova.perfil()).administra, true)

    const outra = await pessoa('email', 'bia@exemplo.com')
    await nova.eu('PUT', `/admin/pessoas/${bia.id}/assinatura`, { plano: 'plus', dias: null })
    await nova.eu('PUT', `/admin/pessoas/${outra.id}/assinatura`, { plano: 'lite', dias: 7 })
    await outra.eu('POST', '/logins', { codigo: codigo('steam', steam(2)), verificador: VERIFICADOR, juntar: true })
    assert.deepEqual((await outra.perfil()).assinatura, { plano: 'plus', ate: null })
  })
})
