import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import type { Aviso } from '../supabase/functions/kymera/conversas.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const CARA = { nome: 'Os Faróis', simbolo: 'gato', cor: 'roxo' }

let toques: Aviso[] = []
const app = criarServidor({
  chaveSteam: 'x',
  segredo: SEGREDO,
  enderecoPublico: 'https://kymera.exemplo/api',
  banco,
  buscar: (async (entrada: string | URL) => {
    const id = new URL(entrada).searchParams.get('steamids')!
    return Response.json({ response: { players: [{ personaname: `Pessoa ${id.at(-1)}`, avatarfull: 'https://a/a.jpg' }] } })
  }) as typeof fetch,
  campainha: { endereco: 'wss://b', chave: 'publica', tocar: async (avisos) => void toques.push(...avisos) }
})

function entrar(steamId: string) {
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
    id: async () => (await pedir('GET', '/perfil')).corpo.id as string,
    canal: async () => (await pedir('GET', '/canal')).corpo.canal.nome as string,
    servidores: async () => (await pedir('GET', '/servidores')).corpo.servidores as any[],
    dizer: (canal: number, texto: string, chave = randomUUID()) =>
      pedir('POST', `/canais/${canal}/mensagens`, { texto, chave }),
    textos: async (canal: number) =>
      (await pedir('GET', `/canais/${canal}/mensagens`)).corpo.mensagens?.map((m: any) => m.texto) as string[]
  }
}
type Pessoa = ReturnType<typeof entrar>

describe('servidores', () => {
  const [ana, bia, caio] = ['1', '2', '3'].map((n) => entrar(`7656119797261140${n}`)) as [Pessoa, Pessoa, Pessoa]
  let id = ''
  let geral = 0
  let convite = ''
  const juntar = (p: Pessoa) => p.pedir('POST', '/convites', { convite })
  const papeis = async () =>
    (await ana.pedir('GET', `/servidores/${id}/membros`)).corpo.membros.map((m: any) => [m.nome, m.papel])

  before(() => montarBanco())
  after(() => pg.close())
  beforeEach(async () => {
    await limparBanco()
    await pg.exec('reset role; truncate public.servidores cascade; set role service_role')
    id = (await ana.pedir('POST', '/servidores', CARA)).corpo.id
    geral = (await ana.servidores())[0].canais[0].id
    convite = (await ana.pedir('POST', `/servidores/${id}/convite`)).corpo.convite
    toques = []
  })

  it('nenhuma tabela ou função fica aberta à internet', async () => {
    const { rows } = await pg.query(`
      select p.proname as nome from pg_proc p where p.pronamespace = 'public'::regnamespace
        and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
      union all
      select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        and (not c.relrowsecurity or has_table_privilege('anon', c.oid, 'select'))`)
    assert.deepEqual(rows, [])
  })

  it('nasce privado, com um canal de texto e um de voz', async () => {
    const [servidor] = await ana.servidores()
    assert.deepEqual(
      { ...servidor, avisos: '', canais: servidor.canais.map((c: any) => [c.tipo, c.nome, c.novas]) },
      { id, ...CARA, oficial: false, selo: null, papel: 'dono', avisos: '', canais: [['texto', 'geral', 0], ['voz', 'Sala da galera', 0]] }
    )
    assert.deepEqual(await bia.servidores(), [])
    assert.equal((await bia.pedir('GET', `/servidores/${id}/membros`)).status, 404)
    assert.equal((await bia.pedir('GET', `/canais/${geral}/mensagens`)).status, 404)
    assert.equal((await bia.dizer(geral, 'oi')).status, 400)
    for (const nome of ['', '   ', 5]) assert.equal((await ana.pedir('POST', '/servidores', { ...CARA, nome })).status, 400)
    assert.equal((await ana.pedir('POST', '/servidores', { ...CARA, cor: 'url(x)' })).status, 400)
  })

  it('o convite deixa entrar até ser trocado ou cancelado', async () => {
    assert.equal((await bia.pedir('POST', '/convites', { convite: 'NAOEXIST' })).status, 400)
    const digitado = `${convite.slice(0, 4)}-${convite.slice(4)}`.toLowerCase()
    assert.equal((await bia.pedir('POST', '/convites', { convite: digitado })).corpo.id, id)
    // Entrar de novo não muda nada.
    assert.equal((await juntar(bia)).corpo.id, id)
    assert.deepEqual(await papeis(), [['Pessoa 1', 'dono'], ['Pessoa 2', 'membro']])

    assert.equal((await bia.pedir('GET', `/servidores/${id}/convite`)).status, 403)
    assert.equal((await bia.pedir('POST', `/servidores/${id}/convite`)).status, 403)
    assert.equal((await bia.pedir('DELETE', `/servidores/${id}/convite`)).status, 403)
    const novo = (await ana.pedir('POST', `/servidores/${id}/convite`)).corpo.convite
    assert.equal((await juntar(caio)).status, 400)
    await ana.pedir('DELETE', `/servidores/${id}/convite`)
    assert.equal((await caio.pedir('POST', '/convites', { convite: novo })).status, 400)
    assert.equal((await caio.pedir('POST', '/convites', {})).status, 400)
    assert.equal((await ana.pedir('GET', `/servidores/${id}/convite`)).corpo.convite, null)
  })

  const venceTudo = () => pg.exec("reset role; update public.links_de_convite set vence_em = now(); set role service_role")

  it('o link deixa entrar até vencer ou ser cancelado', async () => {
    const criar = (p: Pessoa, corpo: unknown) => p.pedir('POST', `/servidores/${id}/links`, corpo)
    assert.equal((await criar(bia, { horas: 24 })).status, 403)
    for (const corpo of [{}, { horas: 5 }, { horas: 1, para: 'x' }]) assert.equal((await criar(ana, corpo)).status, 400)
    const link = (await criar(ana, { horas: 24 })).corpo
    assert.ok(Math.abs(Date.parse(link.venceEm) - Date.now() - 24 * 3600_000) < 60_000)

    // Quem recebeu vê o servidor antes de entrar.
    const espiar = (p: Pessoa, codigo: string) => p.pedir('GET', `/convites/${codigo}`)
    assert.deepEqual((await espiar(bia, link.codigo)).corpo.convite, { id, ...CARA, oficial: false, selo: null, pessoas: 1, venceEm: link.venceEm, dentro: false })
    assert.equal((await espiar(ana, convite)).corpo.convite.venceEm, null)
    assert.equal((await espiar(ana, convite)).corpo.convite.dentro, true)
    assert.equal((await espiar(bia, 'NAOEXIST')).status, 404)

    const aceitar = (p: Pessoa, codigo: string) => p.pedir('POST', '/convites', { convite: codigo })
    assert.equal((await aceitar(bia, link.codigo)).corpo.id, id)
    const outro = (await criar(ana, { horas: 1 })).corpo.codigo
    const valendo = async () => (await ana.pedir('GET', `/servidores/${id}/convite`)).corpo
    assert.deepEqual((await valendo()).links.map((l: any) => [l.codigo, l.para]), [[outro, null], [link.codigo, null]])
    assert.equal((await valendo()).convite, convite)

    assert.equal((await bia.pedir('DELETE', `/servidores/${id}/links/${outro}`)).status, 403)
    assert.equal((await ana.pedir('DELETE', `/servidores/${id}/links/${outro}`)).status, 200)
    assert.equal((await aceitar(caio, outro)).status, 400)
    await venceTudo()
    assert.equal((await aceitar(caio, link.codigo)).status, 400)
    assert.equal((await espiar(caio, link.codigo)).status, 404)
    assert.deepEqual((await valendo()).links, [])
  })

  it('o convite de um amigo só serve para ele, uma vez', async () => {
    const [idAna, idBia] = [await ana.id(), await bia.id()]
    const convidar = () => ana.pedir('POST', `/servidores/${id}/links`, { horas: 168, para: idBia })
    assert.equal((await convidar()).corpo.erro, 'Só dá para convidar os seus amigos.')
    await pg.exec(`reset role; insert into public.amizades (de, para, aceita_em) values ('${idAna}', '${idBia}', now()); set role service_role`)
    const antigo = (await convidar()).corpo.codigo
    const { codigo } = (await convidar()).corpo
    const aceitar = (p: Pessoa, qual: string) => p.pedir('POST', '/convites', { convite: qual })
    assert.equal((await aceitar(bia, antigo)).status, 400)
    assert.equal((await aceitar(caio, codigo)).status, 400)
    assert.equal((await caio.pedir('GET', `/convites/${codigo}`)).status, 404)
    // Quem convidou também vê o convite na conversa.
    assert.equal((await ana.pedir('GET', `/convites/${codigo}`)).corpo.convite.dentro, true)
    assert.equal((await aceitar(bia, codigo)).corpo.id, id)
    // Depois de usado, ele ainda leva ao servidor quem está nele, e some da lista dos que valem.
    assert.equal((await bia.pedir('GET', `/convites/${codigo}`)).corpo.convite.dentro, true)
    assert.deepEqual((await ana.pedir('GET', `/servidores/${id}/convite`)).corpo.links, [])
    assert.equal((await convidar()).corpo.erro, 'Essa pessoa já está no servidor.')
    await bia.pedir('DELETE', `/servidores/${id}/membros/eu`)
    assert.equal((await aceitar(bia, codigo)).status, 400)
  })

  it('entrega a mensagem com o autor e conta só o que chegou depois de a pessoa entrar', async () => {
    await ana.dizer(geral, 'antes')
    await juntar(bia)
    assert.equal((await bia.servidores())[0].canais[0].novas, 0)
    toques = []
    const { corpo } = await ana.dizer(geral, ' segredo ')
    const { avisos } = (await bia.servidores())[0]
    // O aviso diz onde olhar, sem o texto.
    assert.deepEqual(toques, [
      { canal: avisos, dados: { servidor: id, tipo: 'mensagem', canal: geral, id: corpo.id, de: await ana.id() } }
    ])
    assert.equal((await ana.servidores())[0].avisos, avisos)
    assert.equal((await bia.servidores())[0].canais[0].novas, 1)
    assert.equal((await ana.servidores())[0].canais[0].novas, 0)
    assert.deepEqual((await mensagens(bia)).map((m: any) => [m.texto, m.minha, m.autor.nome]), [
      ['antes', false, 'Pessoa 1'],
      ['segredo', false, 'Pessoa 1']
    ])
    await bia.pedir('PUT', `/canais/${geral}/lida`, { ate: corpo.id })
    assert.equal((await bia.servidores())[0].canais[0].novas, 0)
  })

  it('não repete o reenvio e segura quem envia demais', async () => {
    const chave = randomUUID()
    const primeira = await ana.dizer(geral, 'uma', chave)
    assert.deepEqual(await ana.dizer(geral, 'uma', chave), primeira)
    const eu = await ana.id()
    for (let i = 1; i < 60; i++) {
      await banco('enviar_no_canal', { p_eu: eu, p_canal: geral, p_texto: `${i}`, p_chave: randomUUID() })
    }
    assert.match((await ana.dizer(geral, 'mais')).corpo.erro, /demais/)
    const { mensagens } = (await ana.pedir('GET', `/canais/${geral}/mensagens`)).corpo
    assert.equal(mensagens.length, 50)
    const antigas = (await ana.pedir('GET', `/canais/${geral}/mensagens?antes=${mensagens[0].id}`)).corpo.mensagens
    assert.equal(antigas.length, 10)
  })

  it('só o dono mexe nos canais e no servidor', async () => {
    await juntar(bia)
    await ana.pedir('PUT', `/servidores/${id}/membros/${await bia.id()}`, { papel: 'moderador' })
    assert.equal((await bia.pedir('POST', `/servidores/${id}/canais`, { tipo: 'texto', nome: 'x' })).status, 400)
    assert.equal((await bia.pedir('PUT', `/canais/${geral}`, { nome: 'x' })).status, 403)
    assert.equal((await bia.pedir('DELETE', `/canais/${geral}`)).status, 403)
    assert.equal((await bia.pedir('PUT', `/servidores/${id}`, CARA)).status, 403)
    assert.equal((await bia.pedir('DELETE', `/servidores/${id}`)).status, 403)
    assert.equal((await caio.pedir('DELETE', `/servidores/${id}`)).status, 404)
    assert.equal((await ana.pedir('PUT', '/servidores/nada', CARA)).status, 404)

    const novo = (await ana.pedir('POST', `/servidores/${id}/canais`, { tipo: 'texto', nome: 'estratégia' })).corpo.id
    await ana.pedir('PUT', `/canais/${novo}`, { nome: 'táticas' })
    await ana.pedir('PUT', `/servidores/${id}`, { ...CARA, nome: 'Novo nome' })
    const [servidor] = await bia.servidores()
    assert.equal(servidor.nome, 'Novo nome')
    assert.equal(servidor.canais.at(-1).nome, 'táticas')
    await ana.pedir('DELETE', `/canais/${novo}`)
    assert.equal((await bia.servidores())[0].canais.length, 2)
    toques = []
    await ana.pedir('DELETE', `/servidores/${id}`)
    assert.deepEqual(toques, [{ canal: servidor.avisos, dados: { servidor: id, tipo: 'servidor' } }])
    assert.deepEqual(await bia.servidores(), [])
  })

  it('quem é removido para de ouvir e não volta com o convite antigo', async () => {
    const link = (await ana.pedir('POST', `/servidores/${id}/links`, { horas: 24 })).corpo.codigo
    await juntar(bia)
    await juntar(caio)
    const [idBia, idCaio] = [await bia.id(), await caio.id()]
    const { avisos } = (await caio.servidores())[0]
    assert.equal((await bia.pedir('DELETE', `/servidores/${id}/membros/${idCaio}`)).status, 400)
    await ana.pedir('PUT', `/servidores/${id}/membros/${idBia}`, { papel: 'moderador' })
    assert.equal((await bia.pedir('DELETE', `/servidores/${id}/membros/${await ana.id()}`)).status, 400)
    toques = []
    assert.equal((await bia.pedir('DELETE', `/servidores/${id}/membros/${idCaio}`)).status, 200)
    assert.deepEqual(toques.map((t) => t.canal), [avisos])
    assert.notEqual((await bia.servidores())[0].avisos, avisos)
    assert.deepEqual(await caio.servidores(), [])
    assert.equal((await juntar(caio)).status, 400)
    assert.equal((await caio.pedir('POST', '/convites', { convite: link })).status, 400)
  })

  it('o dono só sai depois de passar o servidor adiante', async () => {
    await juntar(bia)
    assert.match((await ana.pedir('DELETE', `/servidores/${id}/membros/eu`)).corpo.erro, /passar o servidor/)
    assert.equal((await bia.pedir('PUT', `/servidores/${id}/membros/${await bia.id()}`, { papel: 'dono' })).status, 403)
    assert.equal((await ana.pedir('PUT', `/servidores/${id}/membros/${await bia.id()}`, { papel: 'rei' })).status, 400)
    await ana.pedir('PUT', `/servidores/${id}/membros/${await bia.id()}`, { papel: 'dono' })
    assert.deepEqual(await papeis(), [['Pessoa 2', 'dono'], ['Pessoa 1', 'moderador']])
    assert.equal((await ana.pedir('DELETE', `/servidores/${id}/membros/eu`)).status, 200)
    assert.deepEqual(await ana.servidores(), [])
    // Quem saiu por conta própria pode voltar com o mesmo convite.
    assert.equal((await juntar(ana)).status, 200)
  })

  it('cada um apaga a sua mensagem, e o moderador apaga a de todos', async () => {
    await juntar(bia)
    await juntar(caio)
    const deBia = (await bia.dizer(geral, 'da Bia')).corpo.id
    await caio.pedir('DELETE', `/canais/${geral}/mensagens/${deBia}`)
    assert.deepEqual(await ana.textos(geral), ['da Bia'])
    await ana.pedir('PUT', `/servidores/${id}/membros/${await caio.id()}`, { papel: 'moderador' })
    toques = []
    await caio.pedir('DELETE', `/canais/${geral}/mensagens/${deBia}`)
    assert.deepEqual(await ana.textos(geral), [])
    assert.deepEqual(toques.map((t) => t.dados), [{ servidor: id, tipo: 'apagada', canal: geral }])
    const outra = (await bia.dizer(geral, 'outra')).corpo.id
    await bia.pedir('DELETE', `/canais/${geral}/mensagens/${outra}`)
    assert.deepEqual(await ana.textos(geral), [])
  })

  const mensagens = async (p: Pessoa, canal = geral, parte = 'mensagens') =>
    (await p.pedir('GET', `/canais/${canal}/${parte}`)).corpo.mensagens as any[]

  it('a sala de voz também tem chat', async () => {
    await juntar(bia)
    const sala = (await ana.servidores())[0].canais[1].id
    assert.equal((await ana.dizer(sala, 'Abri a transmissão!')).status, 200)
    assert.deepEqual(await bia.textos(sala), ['Abri a transmissão!'])
    assert.equal((await bia.servidores())[0].canais[1].novas, 1)
    assert.equal((await caio.dizer(sala, 'oi')).status, 400)
    assert.equal((await caio.pedir('GET', `/canais/${sala}/mensagens`)).status, 404)
  })

  it('reage a uma mensagem, uma vez com cada emoji', async () => {
    await juntar(bia)
    const mensagem = (await ana.dizer(geral, 'oi')).corpo.id
    const reagir = (p: Pessoa, emoji: unknown, por = true) =>
      p.pedir('PUT', `/canais/${geral}/mensagens/${mensagem}/reacao`, { emoji, por })
    toques = []
    assert.equal((await reagir(bia, '🔥')).status, 200)
    assert.deepEqual(toques.map((t) => t.dados), [{ servidor: id, tipo: 'mudou', canal: geral }])
    await reagir(bia, '🔥')
    await reagir(ana, '👍🏽')
    await reagir(ana, '🔥')
    assert.deepEqual((await mensagens(ana))[0].reacoes, [
      { emoji: '🔥', quantas: 2, minha: true, nomes: ['Pessoa 2', 'Pessoa 1'] },
      { emoji: '👍🏽', quantas: 1, minha: true, nomes: ['Pessoa 1'] }
    ])
    await reagir(ana, '🔥', false)
    assert.deepEqual((await mensagens(ana))[0].reacoes[0], { emoji: '🔥', quantas: 1, minha: false, nomes: ['Pessoa 2'] })
    for (const emoji of ['oi', '🔥🔥', '', 5, '<b>']) assert.equal((await reagir(ana, emoji)).status, 400)
    assert.equal((await reagir(caio, '🔥')).status, 400)
    for (let i = 0; i < 18; i++) assert.equal((await reagir(ana, String.fromCodePoint(0x1f600 + i))).status, 200)
    assert.match((await reagir(ana, '🎉')).corpo.erro, /20 emojis/)
    // Quem chega depois ainda soma em um que já existe.
    assert.equal((await reagir(ana, '🔥')).status, 200)
  })

  it('o dono e os moderadores fixam mensagens', async () => {
    await juntar(bia)
    const [primeira, segunda] = [(await bia.dizer(geral, 'regras')).corpo.id, (await bia.dizer(geral, 'mapa')).corpo.id]
    const fixar = (p: Pessoa, m: number, fixada = true) => p.pedir('PUT', `/canais/${geral}/mensagens/${m}/fixada`, { fixada })
    assert.equal((await fixar(bia, primeira)).status, 400)
    await fixar(ana, segunda)
    await fixar(ana, primeira)
    await fixar(ana, segunda)
    assert.deepEqual((await mensagens(bia, geral, 'fixadas')).map((m) => m.texto), ['regras', 'mapa'])
    assert.equal((await mensagens(bia))[0].fixada, true)
    await fixar(ana, primeira, false)
    assert.deepEqual((await mensagens(bia, geral, 'fixadas')).map((m) => m.texto), ['mapa'])
    assert.equal((await caio.pedir('GET', `/canais/${geral}/fixadas`)).status, 404)
  })

  it('procura nas mensagens, sem ligar para acentos', async () => {
    await juntar(bia)
    for (const texto of ['Já volto', 'jantar às 8', 'nada']) await ana.dizer(geral, texto)
    const achar = async (p: Pessoa, texto: string) =>
      (await p.pedir('GET', `/canais/${geral}/busca?texto=${encodeURIComponent(texto)}`)).corpo.mensagens?.map((m: any) => m.texto)
    assert.deepEqual(await achar(bia, 'JA'), ['jantar às 8', 'Já volto'])
    assert.deepEqual(await achar(bia, 'às'), ['jantar às 8'])
    assert.deepEqual(await achar(bia, '%'), [])
    assert.equal(await achar(bia, ' '), undefined)
    assert.equal(await achar(caio, 'nada'), undefined)
  })

  it('um canal silenciado vale só para quem o silenciou', async () => {
    await juntar(bia)
    assert.equal((await bia.pedir('PUT', `/canais/${geral}/silenciado`, { silenciado: true })).status, 200)
    assert.equal((await caio.pedir('PUT', `/canais/${geral}/silenciado`, { silenciado: true })).status, 404)
    const canal = async (p: Pessoa) => (await p.servidores())[0].canais[0]
    assert.equal((await canal(bia)).silenciado, true)
    assert.equal((await canal(ana)).silenciado, false)
    await ana.dizer(geral, 'oi')
    assert.equal((await canal(bia)).novas, 1)
    await bia.pedir('PUT', `/canais/${geral}/silenciado`, { silenciado: false })
    assert.deepEqual([(await canal(bia)).silenciado, (await canal(bia)).novas], [false, 1])
  })

  it('os membros veem quem está online e em que jogo, menos quem está invisível', async () => {
    await juntar(bia)
    const daBia = async () => {
      const { estado, jogo } = (await ana.pedir('GET', `/servidores/${id}/membros`)).corpo.membros[1]
      return { estado, jogo }
    }
    assert.deepEqual(await daBia(), { estado: 'offline', jogo: null })
    await bia.pedir('POST', '/presenca', { estado: 'online', jogo: { nome: 'Farol', appId: '10' } })
    assert.deepEqual(await daBia(), { estado: 'online', jogo: { nome: 'Farol', appId: '10' } })
    await bia.pedir('POST', '/presenca', { estado: 'ausente', jogo: null })
    assert.deepEqual(await daBia(), { estado: 'ausente', jogo: null })
    await bia.pedir('POST', '/presenca', { estado: 'invisivel', jogo: { nome: 'Farol', appId: '10' } })
    assert.deepEqual(await daBia(), { estado: 'offline', jogo: null })
  })

  it('respeita os limites de pessoas, servidores e canais', async () => {
    await pg.query(
      `with novas as (
        insert into public.pessoas (nome, codigo) select 'x', 'LOTA' || lpad(translate(n::text, '01', 'ZY'), 4, 'Z') from generate_series(1, 249) n returning id)
      insert into public.membros (servidor, pessoa) select $1, id from novas`, [id])
    assert.match((await juntar(bia)).corpo.erro, /250 pessoas/)
    for (let i = 0; i < 28; i++) await ana.pedir('POST', `/servidores/${id}/canais`, { tipo: 'texto', nome: `c${i}` })
    assert.match((await ana.pedir('POST', `/servidores/${id}/canais`, { tipo: 'texto', nome: 'x' })).corpo.erro, /30 canais/)
    for (let i = 0; i < 49; i++) await ana.pedir('POST', '/servidores', CARA)
    assert.match((await ana.pedir('POST', '/servidores', CARA)).corpo.erro, /50 servidores/)
  })

  it('o servidor sobrevive à conta do dono, e some quando fica vazio', async () => {
    await juntar(bia)
    await juntar(caio)
    await ana.pedir('PUT', `/servidores/${id}/membros/${await caio.id()}`, { papel: 'moderador' })
    await ana.dizer(geral, 'da Ana')
    await ana.pedir('DELETE', '')
    assert.equal((await caio.servidores())[0].papel, 'dono')
    assert.equal((await bia.servidores())[0].papel, 'membro')
    assert.deepEqual(await bia.textos(geral), [])
    await caio.pedir('DELETE', '')
    assert.equal((await bia.servidores())[0].papel, 'dono')
    await bia.pedir('DELETE', '')
    const { rows } = await pg.query<{ n: number }>('select count(*)::int as n from public.servidores')
    assert.equal(rows[0]!.n, 0)
  })

  it('juntar contas traz os servidores e as mensagens, com o papel mais alto', async () => {
    const idOutra = await banco('entrar', {
      p_provedor: 'google', p_sujeito: 'g1', p_rotulo: null, p_nome: 'Bia', p_avatar: null, p_codigo: 'ABCDEFGH'
    })
    await juntar(bia)
    await banco('aceitar_convite', { p_eu: idOutra, p_convite: convite })
    await ana.pedir('PUT', `/servidores/${id}/membros/${idOutra}`, { papel: 'dono' })
    await banco('criar_servidor', { p_eu: idOutra, p_nome: 'Só da outra', p_simbolo: 'gato', p_cor: 'roxo' })
    await banco('enviar_no_canal', { p_eu: idOutra, p_canal: geral, p_texto: 'da outra', p_chave: randomUUID() })
    const [{ id: daOutra }] = await mensagens(ana)
    for (const eu of [idOutra, await bia.id()]) await banco('reagir_no_canal', { p_eu: eu, p_id: daOutra, p_emoji: '🔥', p_por: true })
    await banco('reagir_no_canal', { p_eu: idOutra, p_id: daOutra, p_emoji: '🎉', p_por: true })
    await pg.query(`select public.ligar_login($1, 'google', 'g1', null, true)`, [await bia.id()])
    assert.deepEqual((await mensagens(bia))[0].reacoes.map((r: any) => [r.emoji, r.quantas, r.minha]), [['🔥', 1, true], ['🎉', 1, true]])
    assert.deepEqual((await bia.servidores()).map((s) => [s.nome, s.papel]), [['Os Faróis', 'dono'], ['Só da outra', 'dono']])
    assert.deepEqual((await mensagens(bia)).map((m: any) => [m.texto, m.minha]), [['da outra', true]])
  })
})
