import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import { criarCampainha } from '../supabase/functions/kymera/conversas.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const [ANA, BIA, CAIO] = ['76561197972611401', '76561197972611402', '76561197972611403']

const buscar = (async (entrada: string | URL) => {
  const id = new URL(entrada).searchParams.get('steamids')
  return Response.json({ response: { players: [{ personaname: `Pessoa ${id}`, avatarfull: 'https://a/a.jpg' }] } })
}) as typeof fetch

/** Canais avisados, em ordem. */
let toques: string[][] = []
let realtimeFora = false
const app = criarServidor({
  chaveSteam: 'x',
  segredo: SEGREDO,
  enderecoPublico: 'https://kymera.exemplo/api',
  banco,
  buscar,
  campainha: {
    endereco: 'wss://banco.exemplo/realtime/v1/websocket',
    chave: 'publica',
    async tocar(canais) {
      if (realtimeFora) throw new Error('fora do ar')
      toques.push(canais)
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
    ver: async () => (await pedir('POST', '/presenca', { estado: 'online', jogo: null })).corpo,
    dizer: (amigo: string, texto: unknown, chave: unknown = randomUUID()) =>
      pedir('POST', `/conversas/${amigo}`, { texto, chave }),
    textos: async (amigo: string) =>
      (await pedir('GET', `/conversas/${amigo}`)).corpo.mensagens.map((m: any) => m.texto) as string[],
    conversas: async () => (await pedir('GET', '/conversas')).corpo.conversas as any[]
  }
}
type Pessoa = ReturnType<typeof entrar>

async function ficarAmigos(a: Pessoa, b: Pessoa) {
  await a.pedir('POST', '/amigos', { codigo: (await b.ver()).codigo })
  const [pedido] = (await b.ver()).recebidos
  await b.pedir('PUT', `/amigos/${pedido.id}`)
}

describe('conversas', () => {
  const [ana, bia, caio] = [entrar(ANA), entrar(BIA), entrar(CAIO)]
  let idAna = ''
  let idBia = ''

  before(() => montarBanco())
  after(() => pg.close())
  beforeEach(async () => {
    await limparBanco()
    await ficarAmigos(ana, bia)
    idAna = await ana.id()
    idBia = await bia.id()
    toques = []
    realtimeFora = false
  })

  it('entrega a mensagem, conta as novas e avisa os aparelhos dos dois', async () => {
    const { status, corpo } = await ana.dizer(idBia, '  Oi!\r\nVamos jogar?\u0000 ')
    assert.equal(status, 200)
    assert.deepEqual(toques, [[await ana.canal(), await bia.canal()]])

    const [mensagem] = (await bia.pedir('GET', `/conversas/${idAna}`)).corpo.mensagens
    assert.ok(Date.parse(mensagem.em) > Date.now() - 60_000)
    assert.deepEqual({ ...mensagem, em: '' }, { id: corpo.id, minha: false, texto: 'Oi!\nVamos jogar?', em: '' })

    const [recebida] = await bia.conversas()
    assert.equal(recebida.amigo, idAna)
    assert.equal(recebida.novas, 1)
    assert.equal(recebida.ultima.texto, 'Oi!\nVamos jogar?')
    const [enviada] = await ana.conversas()
    assert.equal(enviada.novas, 0)
    assert.equal(enviada.ultima.minha, true)
  })

  it('marca como lida só até a mensagem vista', async () => {
    const primeira = (await ana.dizer(idBia, 'um')).corpo.id
    await ana.dizer(idBia, 'dois')
    await bia.pedir('PUT', `/conversas/${idAna}/lida`, { ate: primeira })
    assert.equal((await bia.conversas())[0].novas, 1)
    await bia.pedir('PUT', `/conversas/${idAna}/lida`, { ate: Number.MAX_SAFE_INTEGER })
    assert.equal((await bia.conversas())[0].novas, 0)
    await ana.dizer(idBia, 'três')
    assert.equal((await bia.conversas())[0].novas, 1)
    assert.equal((await bia.pedir('PUT', `/conversas/${idAna}/lida`, { ate: 'x' })).status, 400)
  })

  it('não repete a mensagem reenviada e entrega mesmo sem o aviso', async () => {
    realtimeFora = true
    const chave = randomUUID()
    const primeira = await ana.dizer(idBia, 'uma vez', chave)
    assert.deepEqual(await ana.dizer(idBia, 'uma vez', chave), primeira)
    assert.deepEqual(await bia.textos(idAna), ['uma vez'])
  })

  it('só conversa quem é amigo, e desfazer a amizade fecha a conversa', async () => {
    const idCaio = await caio.id()
    for (const alvo of [idCaio, idAna, randomUUID(), 'nada']) {
      assert.notEqual((await ana.dizer(alvo, 'oi')).status, 200, alvo)
      assert.equal((await ana.pedir('GET', `/conversas/${alvo}`)).status, 404, alvo)
    }
    await ana.dizer(idBia, 'segredo')
    assert.deepEqual(await caio.conversas(), [])
    await bia.pedir('DELETE', `/amigos/${idAna}`)
    assert.equal((await ana.dizer(idBia, 'oi')).status, 400)
    assert.equal((await bia.pedir('GET', `/conversas/${idAna}`)).status, 404)
    assert.deepEqual(await bia.conversas(), [])
  })

  it('recusa texto vazio, longo ou sem chave, e segura quem envia demais', async () => {
    for (const texto of ['', ' \n ', 'a'.repeat(2001), 7, null]) assert.equal((await ana.dizer(idBia, texto)).status, 400)
    assert.equal((await ana.dizer(idBia, 'oi', 'x')).status, 400)
    assert.equal((await ana.dizer(idBia, '🎮'.repeat(2000))).status, 200)
    for (let i = 1; i < 60; i++) await banco('enviar_mensagem', { p_eu: idAna, p_para: idBia, p_texto: `${i}`, p_chave: randomUUID() })
    assert.match((await ana.dizer(idBia, 'mais uma')).corpo.erro, /demais/)
    assert.equal((await bia.dizer(idAna, 'eu posso')).status, 200)
  })

  it('mostra 50 por vez, das mais novas para as antigas', async () => {
    for (let i = 1; i <= 55; i++) await banco('enviar_mensagem', { p_eu: idAna, p_para: idBia, p_texto: `${i}`, p_chave: randomUUID() })
    const { mensagens } = (await bia.pedir('GET', `/conversas/${idAna}`)).corpo
    assert.deepEqual([mensagens.length, mensagens[0].texto, mensagens.at(-1).texto], [50, '6', '55'])
    const antigas = (await bia.pedir('GET', `/conversas/${idAna}?antes=${mensagens[0].id}`)).corpo.mensagens
    assert.deepEqual(antigas.map((m: any) => m.texto), ['1', '2', '3', '4', '5'])
  })

  it('só quem escreveu apaga, e some para os dois', async () => {
    const { id } = (await ana.dizer(idBia, 'ops')).corpo
    toques = []
    await bia.pedir('DELETE', `/mensagens/${id}`)
    assert.deepEqual(await ana.textos(idBia), ['ops'])
    assert.deepEqual(toques, [])
    await ana.pedir('DELETE', `/mensagens/${id}`)
    assert.deepEqual(await bia.textos(idAna), [])
    assert.deepEqual(await bia.conversas(), [])
    assert.deepEqual(toques, [[await ana.canal(), await bia.canal()]])
  })

  it('juntar contas traz as conversas, e apagar a conta apaga as mensagens', async () => {
    // A mesma pessoa conversou com Bia por duas contas, e as duas contas conversaram entre si.
    const idOutra = await banco('entrar', {
      p_provedor: 'google', p_sujeito: 'g1', p_rotulo: null, p_nome: 'Ana', p_avatar: null, p_codigo: 'ABCDEFGH'
    })
    await pg.query(
      `insert into public.amizades (de, para, aceita_em) values ($1, $2, now()), ($1, $3, now())`, [idOutra, idBia, idAna])
    await banco('enviar_mensagem', { p_eu: idOutra, p_para: idBia, p_texto: 'da outra', p_chave: randomUUID() })
    await banco('enviar_mensagem', { p_eu: idOutra, p_para: idAna, p_texto: 'para mim', p_chave: randomUUID() })
    await ana.dizer(idBia, 'desta')
    await pg.query(`select public.ligar_login($1, 'google', 'g1', null, true)`, [idAna])

    assert.deepEqual(await bia.textos(idAna), ['da outra', 'desta'])
    assert.equal((await bia.conversas())[0].novas, 2)
    assert.deepEqual((await ana.conversas()).map((c) => c.amigo), [idBia])

    await banco('apagar_pessoa', { p_eu: idAna })
    const { rows } = await pg.query<{ n: number }>('select count(*)::int as n from public.mensagens')
    assert.equal(rows[0]!.n, 0)
  })
})

it('o aviso não leva conteúdo e usa a chave secreta só no cabeçalho', async () => {
  const pedidos: [string, RequestInit][] = []
  let status = 202
  const campainha = criarCampainha({ endereco: 'https://banco.exemplo', chave: 'publica', segredo: 'secreta' }, (async (
    url: string,
    opcoes: RequestInit
  ) => {
    pedidos.push([url, opcoes])
    return new Response(null, { status })
  }) as typeof fetch)
  assert.equal(campainha.endereco, 'wss://banco.exemplo/realtime/v1/websocket')
  await campainha.tocar(['a', 'b'])
  const [url, { headers, body }] = pedidos[0]!
  assert.equal(url, 'https://banco.exemplo/realtime/v1/api/broadcast')
  assert.equal(new Headers(headers).get('apikey'), 'secreta')
  assert.deepEqual(JSON.parse(body as string), {
    messages: ['a', 'b'].map((topic) => ({ topic, event: 'novidade', payload: {} }))
  })
  status = 500
  await assert.rejects(campainha.tocar(['a']), /resposta 500/)
})
