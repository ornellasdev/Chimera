import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import type { Aviso } from '../supabase/functions/kymera/conversas.ts'
import type { Despertador } from '../supabase/functions/kymera/despertador.ts'
import { chaveDoJogo } from '../supabase/functions/kymera/partidas.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const HORA_MS = 3600_000

let toques: Aviso[] = []
let acordados: string[] = []
const app = criarServidor({
  chaveSteam: 'x',
  segredo: SEGREDO,
  enderecoPublico: 'https://kymera.exemplo/api',
  banco,
  buscar: (async (entrada: string | URL) => {
    const id = new URL(entrada).searchParams.get('steamids')!
    return Response.json({ response: { players: [{ personaname: `Pessoa ${id.at(-1)}`, avatarfull: 'https://a/a.jpg' }] } })
  }) as typeof fetch,
  campainha: { endereco: 'wss://b', chave: 'publica', tocar: async (avisos) => void toques.push(...avisos) },
  despertador: {
    aplicativo: {} as Despertador['aplicativo'],
    acordar: async (fid) => {
      acordados.push(fid)
      return true
    }
  }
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
    partidas: async () => (await pedir('GET', '/partidas')).corpo.partidas as any[],
    compartilhar: async (com: string | null, jogos: unknown[] = [], soSteam = false) => {
      await pedir('PUT', '/partilha', { com })
      return (await pedir('PUT', '/partilha/jogos', { jogos, soSteam })).corpo.ligada as boolean
    },
    comuns: async (...pessoas: string[]) => (await pedir('POST', '/comuns', { pessoas })).corpo
  }
}
type Pessoa = ReturnType<typeof entrar>
const comPoder = (sql: string) => pg.exec(`reset role; ${sql}; set role service_role`)
const jogo = (nome: string, appId?: string, oculto?: boolean) => ({ nome, appId: appId ?? null, ...(oculto !== undefined && { oculto }) })

describe('partidas', () => {
  const [ana, bia, caio, duda] = ['1', '2', '3', '4'].map((n) => entrar(`7656119797261140${n}`)) as [Pessoa, Pessoa, Pessoa, Pessoa]
  let ids: Record<'ana' | 'bia' | 'caio' | 'duda', string>
  let servidor = ''
  let geral = 0
  let sala = 0
  const pedido = (mais: object = {}) => ({
    nome: 'Comboio noturno',
    jogo: { nome: 'Forza Horizon 5', appId: '1551360' },
    quando: new Date(Date.now() + HORA_MS).toISOString(),
    vagas: 3,
    ...mais
  })
  const criar = (p: Pessoa, mais?: object) => p.pedir('POST', '/partidas', pedido(mais))
  const contar = async (tabela: string) => (await pg.query<{ n: number }>(`select count(*)::int as n from public.${tabela}`)).rows[0]!.n

  before(() => montarBanco())
  after(() => pg.close())
  beforeEach(async () => {
    await limparBanco()
    await comPoder('truncate public.servidores cascade')
    ids = { ana: await ana.id(), bia: await bia.id(), caio: await caio.id(), duda: await duda.id() }
    servidor = (await ana.pedir('POST', '/servidores', { nome: 'Covil', simbolo: 'gato', cor: 'roxo' })).corpo.id
    const { canais } = (await ana.pedir('GET', '/servidores')).corpo.servidores[0]
    ;[geral, sala] = canais.map((c: any) => c.id)
    const { convite } = (await ana.pedir('POST', `/servidores/${servidor}/convite`)).corpo
    await caio.pedir('POST', '/convites', { convite })
    await comPoder(`insert into public.amizades (de, para, aceita_em) values ('${ids.ana}', '${ids.bia}', now())`)
    toques = []
    acordados = []
  })

  it('publica no canal e convida os amigos pela conversa', async () => {
    await bia.pedir('PUT', '/aparelho', { fid: 'celular-da-bia' })
    const { codigo } = (await criar(ana, { canal: geral, voz: sala, convidados: [ids.bia] })).corpo
    const texto = `Bora jogar Forza Horizon 5? Comboio noturno: https://kymera.ornsoft.com.br/partida/${codigo}`
    assert.equal((await caio.pedir('GET', `/canais/${geral}/mensagens`)).corpo.mensagens[0].texto, texto)
    assert.equal((await bia.pedir('GET', `/conversas/${ids.ana}`)).corpo.mensagens[0].texto, texto)
    assert.deepEqual(acordados, ['celular-da-bia'])
    const daBia = toques.filter((t) => t.canal !== '' && t.dados.tipo === 'conversas').map((t) => t.canal)
    assert.deepEqual(daBia.sort(), [await ana.canal(), await bia.canal()].sort())
    assert.equal(toques.filter((t) => t.dados.tipo === 'mensagem').length, 1)
    // Nenhum aviso leva o nome da partida nem do jogo.
    assert.doesNotMatch(JSON.stringify(toques), /Comboio|Forza/)

    const { partida } = (await caio.pedir('GET', `/partidas/${codigo}`)).corpo
    assert.deepEqual(
      { ...partida, quando: '' },
      {
        codigo, nome: 'Comboio noturno', jogo: { nome: 'Forza Horizon 5', appId: '1551360' }, quando: '', vagas: 3, lembrar: true,
        servidor, minha: false, dono: 'Pessoa 1', vai: false, voz: { canal: sala, nome: 'Sala da galera' },
        pessoas: [{ id: ids.ana, nome: 'Pessoa 1', avatar: 'https://a/a.jpg' }]
      }
    )
    // Bia foi convidada, mas não está no servidor, então não vê a sala.
    assert.equal((await bia.pedir('GET', `/partidas/${codigo}`)).corpo.partida.voz, null)
    // Quem não foi convidado não vê, mesmo com o código.
    assert.equal((await duda.pedir('GET', `/partidas/${codigo}`)).status, 404)
    assert.equal((await duda.pedir('PUT', `/partidas/${codigo}`, { vai: true })).status, 404)
    for (const [p, n] of [[ana, 1], [bia, 1], [caio, 1], [duda, 0]] as const) assert.equal((await p.partidas()).length, n)
  })

  it('recusa pedidos ruins sem deixar nada pela metade', async () => {
    const ruins = [
      {}, { nome: ' ' , canal: geral }, { jogo: null, canal: geral }, { quando: 'x', canal: geral }, { vagas: 1, canal: geral }, { vagas: 21, canal: geral },
      { quando: new Date(Date.now() - 2 * HORA_MS).toISOString(), canal: geral },
      { quando: new Date(Date.now() + 91 * 24 * HORA_MS).toISOString(), canal: geral },
      { canal: sala, voz: geral }, { canal: geral, voz: geral }, { voz: sala, convidados: [ids.bia] }, { convidados: ['x'] }
    ]
    for (const mais of ruins) assert.equal((await criar(ana, mais)).status, 400, JSON.stringify(mais))
    assert.equal((await criar(duda, { canal: geral })).status, 400)
    // Bia é amiga e Duda não: nem a mensagem da Bia fica.
    assert.match((await criar(ana, { canal: geral, convidados: [ids.bia, ids.duda] })).corpo.erro, /seus amigos/)
    for (const tabela of ['partidas', 'participantes', 'mensagens', 'mensagens_de_canal']) assert.equal(await contar(tabela), 0, tabela)
    for (let i = 0; i < 20; i++) assert.equal((await criar(ana, { canal: geral })).status, 200)
    assert.match((await criar(ana, { canal: geral })).corpo.erro, /20 partidas/)
  })

  it('enche até as vagas, e quem desiste abre lugar', async () => {
    const { codigo } = (await criar(ana, { vagas: 2, canal: geral, convidados: [ids.bia] })).corpo
    const responder = (p: Pessoa, vai: boolean) => p.pedir('PUT', `/partidas/${codigo}`, { vai })
    toques = []
    const { partida } = (await responder(bia, true)).corpo
    assert.deepEqual([partida.vai, partida.pessoas.map((p: any) => p.id)], [true, [ids.ana, ids.bia]])
    const avisados = toques.filter((t) => t.dados.minha).map((t) => t.canal)
    assert.deepEqual(avisados.sort(), [await ana.canal(), await bia.canal()].sort())
    assert.equal(toques.length, 3)
    assert.match((await responder(caio, true)).corpo.erro, /vagas/)
    assert.equal((await responder(bia, true)).status, 200)
    assert.equal((await responder(bia, false)).corpo.partida.vai, false)
    assert.equal((await responder(caio, true)).corpo.partida.pessoas.length, 2)
    assert.equal((await bia.partidas()).length, 1)
    assert.match((await responder(ana, false)).corpo.erro, /cancelar/)
    assert.equal((await ana.pedir('PUT', `/partidas/${codigo}`, {})).status, 400)
  })

  it('só quem criou cancela', async () => {
    const { codigo } = (await criar(ana, { canal: geral })).corpo
    await caio.pedir('PUT', `/partidas/${codigo}`, { vai: true })
    assert.equal((await caio.pedir('DELETE', `/partidas/${codigo}`)).status, 404)
    toques = []
    assert.equal((await ana.pedir('DELETE', `/partidas/${codigo}`)).status, 200)
    assert.equal(toques.length, 3)
    assert.match((await caio.pedir('GET', `/partidas/${codigo}`)).corpo.erro, /cancelada/)
    assert.equal((await caio.pedir('GET', '/partidas/x')).status, 404)
  })

  it('sai da lista depois de acontecer e é apagada em sete dias', async () => {
    await criar(ana, { canal: geral })
    await comPoder("update public.partidas set quando = now() - interval '7 hours'")
    assert.deepEqual(await ana.partidas(), [])
    assert.equal(await contar('partidas'), 1)
    await comPoder("update public.partidas set quando = now() - interval '8 days'")
    await bia.partidas()
    assert.equal(await contar('partidas'), 0)
  })

  it('quem sai do servidor sai das partidas dele', async () => {
    const daAna = (await criar(ana, { canal: geral })).corpo.codigo
    const doCaio = (await criar(caio, { canal: geral })).corpo.codigo
    await caio.pedir('PUT', `/partidas/${daAna}`, { vai: true })
    await caio.pedir('DELETE', `/servidores/${servidor}/membros/eu`)
    assert.deepEqual(await caio.partidas(), [])
    assert.equal((await ana.pedir('GET', `/partidas/${daAna}`)).corpo.partida.pessoas.length, 1)
    assert.equal((await ana.pedir('GET', `/partidas/${doCaio}`)).status, 404)
  })

  it('só mostra os jogos que todos têm e escolheram compartilhar', async () => {
    assert.equal((await ana.pedir('POST', '/comuns', { pessoas: [ids.bia] })).status, 403)
    // Sem a escolha da pessoa, nada é guardado.
    assert.equal((await ana.pedir('PUT', '/partilha/jogos', { jogos: [jogo('Terraria')] })).corpo.ligada, false)
    assert.equal(await contar('jogos_compartilhados'), 0)

    await ana.compartilhar('amigos', [jogo('Terraria', '105600'), jogo('Deep Rock Galactic™', '548430'), jogo('Só da Ana', '1')])
    assert.deepEqual(await ana.comuns(ids.bia), { faltam: [ids.bia], jogos: [] })
    await bia.compartilhar('amigos', [
      jogo('Terraria Edição Brasileira', '105600'), jogo('deep rock galactic'), jogo('Só da Bia', '2')
    ])
    assert.deepEqual(await ana.comuns(ids.bia), {
      faltam: [],
      jogos: [{ nome: 'Deep Rock Galactic™', appId: '548430' }, { nome: 'Terraria', appId: '105600' }]
    })
    // Caio é só do mesmo servidor.
    await caio.compartilhar('amigos', [jogo('Terraria', '105600')])
    assert.deepEqual((await ana.comuns(ids.caio)).faltam, [ids.caio])
    await caio.pedir('PUT', '/partilha', { com: 'servidores' })
    assert.deepEqual(await ana.comuns(ids.bia, ids.caio), { faltam: [], jogos: [{ nome: 'Terraria', appId: '105600' }] })
    // Duda não conhece ninguém.
    await duda.compartilhar('servidores', [jogo('Terraria', '105600')])
    assert.deepEqual(await duda.comuns(ids.ana, ids.caio), { faltam: [ids.ana, ids.caio].sort(), jogos: [] })
    assert.equal((await ana.pedir('POST', '/comuns', { pessoas: ['x'] })).status, 400)

    // Desligar apaga a lista.
    await bia.compartilhar(null)
    assert.deepEqual((await ana.comuns(ids.bia)).faltam, [ids.bia])
    const { rows } = await pg.query('select from public.jogos_compartilhados where pessoa = $1', [ids.bia])
    assert.equal(rows.length, 0)
  })

  it('um jogo tirado da lista não volta sozinho, nem por outro aparelho', async () => {
    await bia.compartilhar('amigos', [jogo('Terraria', '105600'), jogo('Hades', '1145360')])
    await ana.compartilhar('amigos', [jogo('Terraria', '105600', true), jogo('Hades', '1145360', false), jogo('Local')])
    const nomes = async () => (await ana.comuns(ids.bia)).jogos.map((j: any) => j.nome)
    assert.deepEqual(await nomes(), ['Hades'])
    // O celular manda só os da Steam, sem mexer nos outros.
    const mandar = (jogos: unknown[], soSteam: boolean) => ana.pedir('PUT', '/partilha/jogos', { jogos, soSteam })
    await mandar([jogo('Terraria', '105600'), jogo('Hades', '1145360')], true)
    assert.deepEqual(await nomes(), ['Hades'])
    const guardados = async () =>
      (await pg.query<{ nome: string }>('select nome from public.jogos_compartilhados where pessoa = $1 order by nome', [ids.ana])).rows.map((r) => r.nome)
    assert.deepEqual(await guardados(), ['Hades', 'Local', 'Terraria'])
    // Desinstalado e instalado de novo, em outra loja.
    await mandar([], false)
    assert.deepEqual(await guardados(), ['Terraria'])
    await mandar([jogo('TERRARIA')], false)
    assert.deepEqual(await nomes(), [])
    assert.deepEqual((await ana.pedir('GET', '/partilha')).corpo.com, 'amigos')
    assert.ok((await ana.pedir('GET', '/partilha')).corpo.ocultos.includes('Terraria'))
    await mandar([jogo('Terraria', '105600', false)], false)
    assert.deepEqual(await nomes(), ['Terraria'])
    assert.equal((await mandar('x' as never, false)).status, 400)
  })

  it('aceita uma biblioteca grande', async () => {
    const muitos = Array.from({ length: 3000 }, (_, i) => jogo(`Um jogo com um nome bem comprido, número ${i}`, String(100000 + i)))
    assert.equal(await ana.compartilhar('amigos', muitos), true)
    assert.equal(await bia.compartilhar('amigos', muitos), true)
    const inicio = performance.now()
    assert.equal((await ana.comuns(ids.bia)).jogos.length, 3000)
    assert.ok(performance.now() - inicio < 3000)
  })

  it('reconhece o mesmo jogo com o nome escrito de outro jeito', () => {
    assert.equal(chaveDoJogo('Pokémon™: Edição  Ouro®'), 'pokemonedicaoouro')
    assert.equal(chaveDoJogo('ゼルダの伝説'), chaveDoJogo('ゼルダの伝説 '))
    assert.equal(chaveDoJogo('???'), '???')
  })

  it('juntar contas traz as partidas, e apagar a conta apaga tudo', async () => {
    const outra = await banco('entrar', {
      p_provedor: 'google', p_sujeito: 'g1', p_rotulo: null, p_nome: 'Bia', p_avatar: null, p_codigo: 'ABCDEFGH'
    })
    await comPoder(`insert into public.membros (servidor, pessoa) values ('${servidor}', '${outra}')`)
    const args = { p_nome: 'x', p_jogo: 'x', p_jogo_steam: null, p_quando: new Date(Date.now() + HORA_MS).toISOString(), p_vagas: 4 }
    await banco('criar_partida', {
      p_eu: outra, p_codigo: 'AAAABBBB', ...args, p_canal: geral, p_voz: null, p_lembrar: true, p_convidados: [], p_texto: 'x'
    })
    const { codigo } = (await criar(ana, { canal: geral, convidados: [ids.bia] })).corpo
    await banco('responder_partida', { p_eu: outra, p_codigo: codigo, p_vai: true })
    await pg.query(`select public.ligar_login($1, 'google', 'g1', null, true)`, [ids.bia])
    assert.deepEqual((await bia.partidas()).map((p) => [p.codigo, p.minha, p.vai]).sort(), [['AAAABBBB', true, true], [codigo, false, true]].sort())
    await bia.compartilhar('amigos', [jogo('Hades')])
    await bia.pedir('DELETE', '')
    assert.equal(await contar('partidas'), 1)
    assert.equal(await contar('participantes'), 1)
    assert.equal(await contar('jogos_compartilhados'), 0)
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
})
