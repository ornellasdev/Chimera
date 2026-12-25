import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import type { Aviso } from '../supabase/functions/kymera/conversas.ts'
import { lerRele } from '../supabase/functions/kymera/rele.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'

let toques: Aviso[] = []
let acordados: string[] = []
const rele = { urls: ['turn:rele.exemplo:3478'], username: 'u', credential: 'c' }
const configuracao = {
  chaveSteam: 'x',
  segredo: SEGREDO,
  enderecoPublico: 'https://kymera.exemplo/api',
  banco,
  buscar: (async (entrada: string | URL) => {
    const id = new URL(entrada).searchParams.get('steamids')!
    return Response.json({ response: { players: [{ personaname: `Pessoa ${id.at(-1)}`, avatarfull: 'https://a/a.jpg' }] } })
  }) as typeof fetch,
  campainha: { endereco: 'wss://b', chave: 'publica', tocar: async (avisos: Aviso[]) => void toques.push(...avisos) },
  despertador: {
    aplicativo: { projeto: 'p', remetente: '1', app: 'a', chave: 'c' },
    acordar: async (fid: string, tipo: string) => (acordados.push(`${fid} ${tipo}`), true)
  }
}
const app = criarServidor(configuracao)

function entrar(steamId: string, onde = app) {
  const token = new Selo(SEGREDO).criar('sessao', { steamId }, 60)
  const pedir = async (method: string, caminho: string, corpo?: unknown) => {
    const resposta = await onde.request(`/kymera/eu${caminho}`, {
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
    chamar: (para: { canal?: number; amigo?: string; oculto?: boolean; camera?: boolean }) => pedir('POST', '/voz/entrar', para)
  }
}
type Pessoa = ReturnType<typeof entrar>

describe('chamadas de voz', () => {
  const pessoas = Array.from({ length: 9 }, (_, i) => entrar(`7656119797261141${i}`))
  const [ana, bia, caio] = pessoas as [Pessoa, Pessoa, Pessoa]
  const id: Record<string, string> = {}
  let servidor = ''
  let sala = 0
  let convite = ''
  const nomes = (r: { corpo: any }) => r.corpo.pessoas.map((p: any) => p.nome)
  const naSala = async (p: Pessoa) =>
    (await p.pedir('GET', '/servidores')).corpo.servidores[0].canais[1].pessoas.map((x: any) => x.nome)
  const admin = (sql: string) => pg.exec(`reset role; ${sql}; set role service_role`)

  before(() => montarBanco())
  after(() => pg.close())
  beforeEach(async () => {
    await limparBanco()
    await admin(`truncate public.servidores cascade`)
    servidor = (await ana.pedir('POST', '/servidores', { nome: 'Galera', simbolo: 'gato', cor: 'roxo' })).corpo.id
    sala = (await ana.pedir('GET', '/servidores')).corpo.servidores[0].canais[1].id
    convite = (await ana.pedir('POST', `/servidores/${servidor}/convite`)).corpo.convite
    await bia.pedir('POST', '/convites', { convite })
    id.ana = await ana.id()
    id.bia = await bia.id()
    const { codigo } = (await bia.pedir('GET', '/amigos')).corpo
    await ana.pedir('POST', '/amigos', { codigo })
    await bia.pedir('PUT', `/amigos/${id.ana}`)
    toques = []
    acordados = []
  })

  it('junta quem entra na sala e conta a todos do servidor', async () => {
    const daAna = await ana.chamar({ canal: sala })
    assert.equal(daAna.status, 200)
    assert.deepEqual(nomes(daAna), ['Pessoa 0'])
    const daBia = await bia.chamar({ canal: sala })
    assert.deepEqual(nomes(daBia), ['Pessoa 0', 'Pessoa 1'])
    const aviso = toques.at(-1)!
    assert.equal(aviso.dados.tipo, 'voz')
    assert.equal((aviso.dados.pessoas as any[]).length, 2)
    assert.deepEqual(await naSala(bia), ['Pessoa 0', 'Pessoa 1'])
  })

  it('só entra quem é do servidor, e só em um canal de voz', async () => {
    assert.equal((await caio.chamar({ canal: sala })).status, 400)
    assert.equal((await ana.chamar({ canal: sala - 1 })).status, 400)
  })

  it('entrega a descrição da conexão só a quem está na mesma sala', async () => {
    const daAna = (await ana.chamar({ canal: sala })).corpo
    const daBia = (await bia.chamar({ canal: sala })).corpo
    const [entrouAna, entrouBia] = daBia.pessoas.map((p: any) => p.entrou)
    const vez = randomUUID()
    const sinal = { bilhete: daBia.bilhete, para: id.ana, entrou: entrouAna, sinal: 'oferta', vez, sdp: 'v'.repeat(20_000) }
    toques = []
    assert.deepEqual((await bia.pedir('POST', '/voz/sinal', sinal)).corpo, { entregue: true })
    assert.deepEqual(toques, [
      {
        canal: await ana.canal(),
        dados: { tipo: 'sinal', de: id.bia, entrou: entrouBia, para: entrouAna, sinal: 'oferta', vez, sdp: sinal.sdp }
      }
    ])

    toques = []
    // O bilhete de outra pessoa, e uma entrada que não vale mais.
    assert.deepEqual((await bia.pedir('POST', '/voz/sinal', { ...sinal, bilhete: daAna.bilhete })).corpo, { entregue: false })
    assert.deepEqual((await bia.pedir('POST', '/voz/sinal', { ...sinal, entrou: entrouAna - 1 })).corpo, { entregue: false })
    // O Caio está em outra sala.
    await caio.pedir('POST', '/servidores', { nome: 'Outro', simbolo: 'gato', cor: 'roxo' })
    const canal = (await caio.pedir('GET', '/servidores')).corpo.servidores[0].canais[1].id
    const { bilhete } = (await caio.chamar({ canal })).corpo
    toques = []
    assert.deepEqual((await caio.pedir('POST', '/voz/sinal', { ...sinal, bilhete })).corpo, { entregue: false })
    assert.deepEqual(toques, [])
    for (const errado of [{ sinal: 'x' }, { vez: 'x' }, { sdp: '' }, { sdp: 'v'.repeat(60_000) }, { para: 'x' }]) {
      assert.equal((await bia.pedir('POST', '/voz/sinal', { ...sinal, ...errado })).status, 400)
    }
  })

  it('só deixa entrar com o IP oculto se houver um servidor no meio', async () => {
    const recusa = await ana.chamar({ canal: sala, oculto: true })
    assert.equal(recusa.status, 400)
    assert.match(recusa.corpo.erro, /ocultar o seu IP/)
    assert.deepEqual(await naSala(ana), [])
    assert.equal((await ana.chamar({ canal: sala })).corpo.rele, null)
    const comRele = entrar('76561197972611410', criarServidor({ ...configuracao, rele }))
    assert.deepEqual((await comRele.chamar({ canal: sala, oculto: true })).corpo.rele, rele)
  })

  it('para em 8 pessoas', async () => {
    for (const p of pessoas.slice(2)) await p.pedir('POST', '/convites', { convite })
    for (const p of pessoas.slice(0, 8)) assert.equal((await p.chamar({ canal: sala })).status, 200)
    const nona = await pessoas[8]!.chamar({ canal: sala })
    assert.match(nona.corpo.erro, /8 pessoas/)
    // Quem já está dentro pode voltar.
    assert.equal((await ana.chamar({ canal: sala })).status, 200)
  })

  it('mostra o microfone, avisa só quando muda e esquece quem sai', async () => {
    const { bilhete } = (await ana.chamar({ canal: sala })).corpo
    toques = []
    await ana.pedir('PUT', '/voz', { bilhete, mudo: false })
    assert.equal(toques.length, 0)
    const mudo = await ana.pedir('PUT', '/voz', { bilhete, mudo: true })
    assert.equal(mudo.corpo.pessoas[0].mudo, true)
    assert.equal(toques.length, 1)
    await ana.pedir('DELETE', '/voz', { bilhete })
    assert.deepEqual(await naSala(bia), [])
    assert.equal((await ana.pedir('PUT', '/voz', { bilhete })).status, 410)
  })

  it('troca de aparelho e de sala, e o aparelho antigo não manda mais', async () => {
    const primeiro = (await ana.chamar({ canal: sala })).corpo.bilhete
    const segundo = (await ana.chamar({ amigo: id.bia! })).corpo.bilhete
    assert.deepEqual(await naSala(bia), [])
    // O aparelho antigo não derruba a chamada do novo.
    await ana.pedir('DELETE', '/voz', { bilhete: primeiro })
    assert.equal((await ana.pedir('PUT', '/voz', { bilhete: primeiro })).status, 410)
    assert.equal((await ana.pedir('PUT', '/voz', { bilhete: segundo })).status, 200)
  })

  it('liga para um amigo, acorda o celular e deixa recusar', async () => {
    await bia.pedir('PUT', '/aparelho', { fid: 'celular-da-bia' })
    const canalDaBia = await bia.canal()
    const canalDaAna = await ana.canal()
    await ana.chamar({ amigo: id.bia! })
    assert.deepEqual(acordados, ['celular-da-bia chamada'])
    const toque = toques.find((t) => t.canal === canalDaBia)!
    assert.equal(toque.dados.amigo, id.ana)
    assert.equal((await bia.pedir('GET', '/servidores')).corpo.chamadas[0].amigo, id.ana)
    toques = []
    await bia.pedir('POST', '/voz/recusar', { amigo: id.ana })
    assert.deepEqual(toques.map((t) => [t.canal, t.dados.tipo]), [[canalDaAna, 'recusada'], [canalDaBia, 'recusei']])
    // Atender não acorda ninguém.
    await bia.chamar({ amigo: id.ana! })
    assert.equal(acordados.length, 1)
    assert.equal((await caio.chamar({ amigo: id.ana! })).status, 400)
  })

  it('tira da chamada quem sai do servidor ou deixa de ser amigo', async () => {
    const canalDaAna = await ana.canal()
    const naGalera = (await bia.chamar({ canal: sala })).corpo.bilhete
    await ana.chamar({ canal: sala })
    toques = []
    await ana.pedir('DELETE', `/servidores/${servidor}/membros/${id.bia}`)
    assert.equal((await bia.pedir('PUT', '/voz', { bilhete: naGalera })).status, 410)
    // Quem ficou corta a conexão assim que sabe.
    const paraAna = toques.find((t) => t.canal === canalDaAna)!
    assert.deepEqual((paraAna.dados.pessoas as any[]).map((p) => p.nome), ['Pessoa 0'])
    const comAna = (await bia.chamar({ amigo: id.ana! })).corpo.bilhete
    toques = []
    await ana.pedir('DELETE', `/amigos/${id.bia}`)
    assert.ok(toques.some((t) => t.canal === canalDaAna && t.dados.tipo === 'voz'))
    assert.equal((await bia.pedir('PUT', '/voz', { bilhete: comAna })).status, 410)
  })

  it('tira quem parou de dar sinal', async () => {
    await ana.chamar({ canal: sala })
    await admin(`update public.na_voz set visto_em = now() - interval '3 minutes'`)
    toques = []
    assert.deepEqual(await naSala(bia), [])
    assert.deepEqual(toques[0]!.dados.pessoas, [])
  })

  it('conta quem está transmitindo a tela', async () => {
    const { bilhete } = (await ana.chamar({ canal: sala })).corpo
    toques = []
    assert.equal((await ana.pedir('PUT', '/voz', { bilhete, tela: true })).corpo.pessoas[0].tela, true)
    await ana.pedir('PUT', '/voz', { bilhete, tela: false })
    assert.deepEqual(toques.map((t) => (t.dados.pessoas as any[])[0].tela), [true, false])
  })

  it('conta a câmera à parte da tela, e só de quem tem um aplicativo que a mostra', async () => {
    assert.equal((await ana.chamar({ canal: sala })).corpo.pessoas[0].camera, null)
    const { bilhete, pessoas } = (await bia.chamar({ canal: sala, camera: false })).corpo
    assert.deepEqual(pessoas.map((p: any) => p.camera), [null, false])
    toques = []
    const [, daBia] = (await bia.pedir('PUT', '/voz', { bilhete, tela: true, camera: true })).corpo.pessoas
    assert.deepEqual([daBia.tela, daBia.camera], [true, true])
    assert.equal(toques.length, 1)
    // Sem a câmera no pedido, nada muda.
    await bia.pedir('PUT', '/voz', { bilhete })
    assert.equal(toques.length, 1)
  })

  it('fica desligada sem os avisos na hora', async () => {
    const semVoz = entrar('76561197972611410', criarServidor({ ...configuracao, campainha: null }))
    assert.equal((await semVoz.pedir('GET', '/servidores')).corpo.voz, false)
    assert.match((await semVoz.chamar({ canal: sala })).corpo.erro, /não estão ligadas/)
  })
})

it('lê o servidor TURN só com os três dados', () => {
  const chaves: Record<string, string> = { TURN_ENDERECO: ' turn:rele.exemplo:3480 ', TURN_USERNAME: 'u', TURN_PASSWORD: 'c' }
  assert.deepEqual(lerRele((nome) => chaves[nome]), {
    urls: ['turn:rele.exemplo:3480?transport=udp', 'turn:rele.exemplo:3480?transport=tcp'],
    username: 'u',
    credential: 'c'
  })
  assert.equal(lerRele((nome) => ({ ...chaves, TURN_ENDERECO: 'rele.exemplo' })[nome])!.urls[0], 'turn:rele.exemplo:3478?transport=udp')
  assert.equal(lerRele((nome) => (nome === 'TURN_PASSWORD' ? undefined : chaves[nome])), null)
  assert.equal(lerRele((nome) => ({ ...chaves, TURN_ENDERECO: 'https://rele.exemplo/x' })[nome]), null)
})
