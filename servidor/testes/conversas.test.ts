import assert from 'node:assert/strict'
import { createVerify, generateKeyPairSync, randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import { criarCampainha } from '../supabase/functions/kymera/conversas.ts'
import { criarDespertador } from '../supabase/functions/kymera/despertador.ts'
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
/** Celulares acordados, em ordem. */
let acordados: string[] = []
let motivos: string[] = []
let tipos: unknown[] = []
const app = criarServidor({
  chaveSteam: 'x',
  segredo: SEGREDO,
  enderecoPublico: 'https://kymera.exemplo/api',
  banco,
  buscar,
  campainha: {
    endereco: 'wss://banco.exemplo/realtime/v1/websocket',
    chave: 'publica',
    async tocar(avisos) {
      if (realtimeFora) throw new Error('fora do ar')
      toques.push(avisos.map((a) => a.canal))
      tipos.push(...avisos.map((a) => a.dados.tipo))
    }
  },
  despertador: {
    aplicativo: { projeto: 'p', remetente: '1', app: 'a', chave: 'c' },
    async acordar(fid, tipo) {
      if (fid.includes('quebrado')) throw new Error('fora do ar')
      acordados.push(fid)
      motivos.push(tipo)
      return !fid.includes('antigo')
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
    acordados = []
  })

  it('entrega a mensagem, conta as novas e avisa os aparelhos dos dois', async () => {
    const { status, corpo } = await ana.dizer(idBia, '  Oi!\r\nVamos jogar?\u0000 ')
    assert.equal(status, 200)
    assert.deepEqual(toques, [[await ana.canal(), await bia.canal()]])

    const [mensagem] = (await bia.pedir('GET', `/conversas/${idAna}`)).corpo.mensagens
    assert.ok(Date.parse(mensagem.em) > Date.now() - 60_000)
    assert.deepEqual({ ...mensagem, em: '' }, { id: corpo.id, minha: false, texto: 'Oi!\nVamos jogar?', em: '', reacoes: [] })

    const [recebida] = await bia.conversas()
    assert.equal(recebida.amigo, idAna)
    assert.equal(recebida.novas, 1)
    assert.match(recebida.nome, /^Pessoa/)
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

  it('recusa gif inválido e impede reusar chave em outra conversa', async () => {
    const idCaio = await caio.id()
    await ficarAmigos(ana, caio)
    const gifInvalido = await ana.pedir('POST', `/conversas/${idBia}`, { texto: 'oi', chave: randomUUID(), gif: false })
    assert.equal(gifInvalido.status, 400)
    const chave = randomUUID()
    assert.equal((await ana.dizer(idBia, 'primeira', chave)).status, 200)
    toques = []
    assert.equal((await ana.dizer(idCaio, 'outra', chave)).status, 400)
    assert.deepEqual(toques, [])
    assert.deepEqual(await caio.textos(idAna), [])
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

  it('os dois reagem às mensagens, e mais ninguém', async () => {
    const { id } = (await ana.dizer(idBia, 'consegui!')).corpo
    const reagir = (p: Pessoa, emoji: string, por = true) => p.pedir('PUT', `/mensagens/${id}/reacao`, { emoji, por })
    toques = []
    assert.equal((await reagir(bia, '❤️')).status, 200)
    assert.deepEqual(toques, [[await bia.canal(), await ana.canal()]])
    const reacoes = async (p: Pessoa, com: string) => (await p.pedir('GET', `/conversas/${com}`)).corpo.mensagens[0].reacoes
    const nomes = [(await bia.pedir('GET', '/perfil')).corpo.nome]
    assert.deepEqual(await reacoes(ana, idBia), [{ emoji: '❤️', quantas: 1, minha: false, nomes }])
    assert.equal((await reacoes(bia, idAna))[0].minha, true)
    assert.equal((await reagir(caio, '❤️')).status, 400)
    assert.equal((await reagir(ana, 'oi')).status, 400)
    await reagir(bia, '❤️', false)
    assert.deepEqual(await reacoes(ana, idBia), [])
    // Reagir não conta como mensagem nova.
    assert.equal((await ana.conversas())[0].novas, 0)
  })

  it('acorda só os celulares de quem recebe e esquece os que não existem mais', async () => {
    const registrar = async (quem: Pessoa, fid: unknown) => (await quem.pedir('PUT', '/aparelho', { fid })).status
    for (const fid of ['fid-bia-antigo', 'fid-bia-quebrado', 'fid-bia-novo']) assert.equal(await registrar(bia, fid), 200)
    assert.equal(await registrar(ana, 'fid-da-ana'), 200)
    for (const fid of [undefined, 'x', 'a b c d e f g h', 'a'.repeat(201)]) assert.equal(await registrar(ana, fid), 400)
    assert.deepEqual((await ana.pedir('GET', '/canal')).corpo.firebase, { projeto: 'p', remetente: '1', app: 'a', chave: 'c' })

    assert.equal((await ana.dizer(idBia, 'oi')).status, 200)
    assert.deepEqual(acordados.sort(), ['fid-bia-antigo', 'fid-bia-novo'])
    acordados = []
    // Quem entra em outra conta no mesmo celular leva os avisos junto.
    await registrar(caio, 'fid-bia-novo')
    await ana.dizer(idBia, 'oi de novo')
    assert.deepEqual(acordados, [])
    for (let i = 0; i < 12; i++) await registrar(bia, `fid-numero-${i}`)
    assert.equal((await banco('listar_aparelhos', { p_pessoa: idBia })).length, 10)
  })

  it('avisa na hora sobre um pedido de amizade, uma vez só, e sobre o que acontece com ele', async () => {
    await caio.pedir('PUT', '/aparelho', { fid: 'fid-do-caio' })
    const codigo = (await caio.ver()).codigo
    const [idCaio, dosDois] = [await caio.id(), [await ana.canal(), await caio.canal()]]
    const esperar = async (fazer: () => Promise<unknown>, canais: string[][]) => {
      toques = []
      tipos = []
      await fazer()
      assert.deepEqual(toques, canais)
      assert.ok(tipos.every((t) => t === 'amigos'))
    }
    acordados = []
    motivos = []
    const pedir = () => ana.pedir('POST', '/amigos', { codigo })
    await esperar(pedir, [dosDois])
    assert.deepEqual([acordados, motivos], [['fid-do-caio'], ['amizade']])
    await esperar(pedir, [])
    await esperar(() => ana.pedir('POST', '/amigos', { codigo: 'ZZZZZZZZ' }), [])
    await esperar(() => caio.pedir('PUT', `/amigos/${idAna}`), [[...dosDois].reverse()])
    await esperar(() => ana.pedir('DELETE', `/amigos/${idCaio}`), [dosDois])
    // Sem amizade nem pedido, ninguém consegue chamar o aplicativo de outra pessoa.
    await esperar(() => ana.pedir('DELETE', `/amigos/${idCaio}`), [])
    await esperar(() => ana.pedir('PUT', `/amigos/${idCaio}`), [])

    // Os dois pedem: o segundo pedido aceita o primeiro, e nenhum celular toca de novo.
    await pedir()
    acordados = []
    const { codigo: daAna } = await ana.ver()
    await esperar(() => caio.pedir('POST', '/amigos', { codigo: daAna }), [[...dosDois].reverse()])
    assert.deepEqual(acordados, [])

    await caio.pedir('DELETE', `/amigos/${idAna}`)
    realtimeFora = true
    assert.deepEqual((await pedir()).corpo, { resultado: 'enviado' })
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
  await campainha.tocar(['a', 'b'].map((canal) => ({ canal, dados: { tipo: 'conversas' } })))
  const [url, { headers, body }] = pedidos[0]!
  assert.equal(url, 'https://banco.exemplo/realtime/v1/api/broadcast')
  assert.equal(new Headers(headers).get('apikey'), 'secreta')
  assert.deepEqual(JSON.parse(body as string), {
    messages: ['a', 'b'].map((topic) => ({ topic, event: 'novidade', payload: { tipo: 'conversas' } }))
  })
  status = 500
  await assert.rejects(campainha.tocar([{ canal: 'a', dados: {} }]), /resposta 500/)
})

it('acorda pelo Firebase sem conteúdo e reaproveita o acesso', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  })
  const conta = JSON.stringify({ project_id: 'kymera-1', client_email: 'servico@kymera', private_key: privateKey })
  const cliente = (pacote: string, app: string) => ({
    client_info: { mobilesdk_app_id: app, android_client_info: { package_name: pacote } },
    api_key: [{ current_key: 'publica' }]
  })
  const google = (projeto: string) =>
    JSON.stringify({
      project_info: { project_id: projeto, project_number: '99' },
      client: [cliente('outro.app', 'x'), cliente('br.com.ornsoft.kymera', '1:99:android:1')]
    })
  const pedidos: [string, RequestInit][] = []
  let resposta = () => Response.json({ name: 'ok' })
  const buscar = (async (url: string, opcoes: RequestInit) => {
    pedidos.push([url, opcoes])
    return url.includes('oauth2') ? Response.json({ access_token: 'acesso', expires_in: 3600 }) : resposta()
  }) as typeof fetch

  const despertador = criarDespertador(conta, google('kymera-1'), buscar)!
  assert.deepEqual(despertador.aplicativo, { projeto: 'kymera-1', remetente: '99', app: '1:99:android:1', chave: 'publica' })
  assert.equal(await despertador.acordar('fid-1', 'mensagem'), true)
  const [cabeca, corpo, assinatura] = (pedidos[0]![1].body as URLSearchParams).get('assertion')!.split('.')
  assert.ok(createVerify('RSA-SHA256').update(`${cabeca}.${corpo}`).verify(publicKey, assinatura!, 'base64url'))
  assert.equal(pedidos[1]![0], 'https://fcm.googleapis.com/v1/projects/kymera-1/messages:send')
  assert.deepEqual(JSON.parse(pedidos[1]![1].body as string).message, {
    fid: 'fid-1',
    data: { tipo: 'mensagem' },
    android: { priority: 'HIGH', ttl: '86400s', collapseKey: 'mensagem' }
  })

  resposta = () => Response.json({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }, { status: 404 })
  assert.equal(await despertador.acordar('fid-1', 'mensagem'), false)
  resposta = () => new Response('', { status: 503 })
  await assert.rejects(despertador.acordar('fid-1', 'mensagem'), /resposta 503/)
  assert.equal(pedidos.filter(([url]) => url.includes('oauth2')).length, 1)

  assert.equal(criarDespertador(conta, undefined), null)
  assert.equal(criarDespertador('{quebrado', google('kymera-1')), null)
  assert.equal(criarDespertador(conta, google('outro')), null)
})
