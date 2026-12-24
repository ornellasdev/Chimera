import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import type { Aviso } from '../supabase/functions/kymera/conversas.ts'
import { criarEstudio, lerChavesDoEstudio, type Estudio, type Faixa } from '../supabase/functions/kymera/estudio.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'

let toques: Aviso[] = []
let acordados: string[] = []
let uso = 0
let falhar: 'faixas' | 'uso' | null = null
let sessoes = 0
let encerradas: string[] = []
const abertas: { sessao: string; faixas: Faixa[] }[] = []
const estudio: Estudio = {
  criarSessao: async () => `sessao-${++sessoes}`,
  async abrirFaixas(sessao, faixas, oferta) {
    if (falhar === 'faixas') throw new Error('falhou')
    abertas.push({ sessao, faixas })
    return {
      sessionDescription: { type: oferta ? 'answer' : 'offer', sdp: `sdp de ${sessao}` },
      tracks: faixas.map((f, i) => ({ mid: f.location === 'local' ? f.mid : String(10 + i), trackName: f.trackName, ...(f.location === 'remote' && { sessionId: f.sessionId }) }))
    }
  },
  responder: async () => {},
  fecharFaixas: async () => ({ sessionDescription: { type: 'answer', sdp: 'fechado' }, tracks: [] }),
  encerrar: async (sessao) => void encerradas.push(sessao),
  async verUso() {
    if (falhar === 'uso') throw new Error('falhou')
    return uso
  }
}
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
const app = criarServidor({ ...configuracao, estudio })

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
    chamar: (para: { canal?: number; amigo?: string }) => pedir('POST', '/voz/entrar', { ...para, oferta: 'v=0', mid: '0' })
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
    await admin(`truncate public.servidores, public.sessoes_a_fechar cascade;
      update public.uso_da_voz set bytes = 0, conferido_em = '-infinity', tentado_em = '-infinity'`)
    uso = 5e9
    falhar = null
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
    encerradas = []
    abertas.length = 0
  })

  it('aceita a descrição de uma conexão com muita gente, que passa de 8 KB', async () => {
    const { bilhete } = (await ana.chamar({ canal: sala })).corpo
    assert.equal((await ana.pedir('PUT', '/voz/resposta', { bilhete, sdp: 'v'.repeat(60_000) })).status, 200)
    const exagero = { method: 'POST', headers: { Authorization: 'Bearer x' }, body: 'v'.repeat(300_000) }
    assert.equal((await app.request('/kymera/eu/voz/entrar', exagero)).status, 413)
    assert.equal((await app.request('/kymera/eu/presenca', { ...exagero, body: 'v'.repeat(9_000) })).status, 413)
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
    // As conexões ficam só no servidor.
    assert.ok(!JSON.stringify(toques).includes('sessao-'))
    assert.deepEqual(await naSala(bia), ['Pessoa 0', 'Pessoa 1'])

    const ouvir = await bia.pedir('POST', '/voz/ouvir', { bilhete: daBia.corpo.bilhete, faixas: [{ pessoa: id.ana, faixa: 'voz' }] })
    assert.deepEqual(ouvir.corpo.faixas, [{ mid: '10', pessoa: id.ana, faixa: 'voz' }])
    assert.ok(ouvir.corpo.oferta)
    assert.equal((await bia.pedir('PUT', '/voz/resposta', { bilhete: daBia.corpo.bilhete, sdp: 'v=0' })).status, 200)
  })

  it('só deixa ouvir quem está na mesma sala, e só entra quem é do servidor', async () => {
    assert.equal((await caio.chamar({ canal: sala })).status, 400)
    await ana.chamar({ canal: sala })
    const outro = (await caio.pedir('POST', '/servidores', { nome: 'Outro', simbolo: 'gato', cor: 'roxo' })).status
    assert.equal(outro, 200)
    const canal = (await caio.pedir('GET', '/servidores')).corpo.servidores[0].canais[1].id
    const { bilhete } = (await caio.chamar({ canal })).corpo
    const espiar = await caio.pedir('POST', '/voz/ouvir', { bilhete, faixas: [{ pessoa: id.ana, faixa: 'voz' }, { pessoa: '__proto__', faixa: 'voz' }] })
    assert.deepEqual(espiar.corpo, { oferta: null, faixas: [] })
    // Um canal de texto não é uma sala.
    assert.equal((await ana.chamar({ canal: sala - 1 })).status, 400)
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
    assert.equal(encerradas.length, 1)
    assert.equal((await ana.pedir('PUT', '/voz', { bilhete })).status, 410)
  })

  it('troca de aparelho e de sala sem deixar a conexão antiga aberta', async () => {
    const primeiro = (await ana.chamar({ canal: sala })).corpo.bilhete
    const segundo = (await ana.chamar({ amigo: id.bia! })).corpo.bilhete
    assert.deepEqual(await naSala(bia), [])
    assert.equal(encerradas.length, 1)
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
    const naGalera = (await bia.chamar({ canal: sala })).corpo.bilhete
    await ana.pedir('DELETE', `/servidores/${servidor}/membros/${id.bia}`)
    assert.equal((await bia.pedir('PUT', '/voz', { bilhete: naGalera })).status, 410)
    const comAna = (await bia.chamar({ amigo: id.ana! })).corpo.bilhete
    await ana.pedir('DELETE', `/amigos/${id.bia}`)
    assert.equal((await bia.pedir('PUT', '/voz', { bilhete: comAna })).status, 410)
    await ana.pedir('GET', '/servidores')
    assert.equal(encerradas.length, 2)
  })

  it('tira quem parou de dar sinal', async () => {
    await ana.chamar({ canal: sala })
    await admin(`update public.na_voz set visto_em = now() - interval '3 minutes'`)
    toques = []
    assert.deepEqual(await naSala(bia), [])
    assert.deepEqual(toques[0]!.dados.pessoas, [])
    assert.equal(encerradas.length, 1)
  })

  it('transmite a tela e para', async () => {
    const { bilhete } = (await ana.chamar({ canal: sala })).corpo
    const tela = await ana.pedir('POST', '/voz/tela', { bilhete, oferta: 'v=0', mid: '1', midDoSom: '2' })
    assert.equal(tela.corpo.pessoas[0].tela, true)
    assert.deepEqual(abertas.at(-1)!.faixas.map((f) => f.trackName), ['tela', 'som'])
    await ana.pedir('PUT', '/voz/fechar', { bilhete, oferta: 'v=0', mids: ['1', '2'], tela: true })
    assert.equal((toques.at(-1)!.dados.pessoas as any[])[0].tela, false)
  })

  it('acaba com todas as chamadas antes do limite grátis', async () => {
    const { bilhete } = (await ana.chamar({ canal: sala })).corpo
    uso = 860e9
    // Antes de 10 minutos, vale a última conta.
    assert.equal((await ana.pedir('PUT', '/voz', { bilhete })).status, 200)
    await admin(`update public.uso_da_voz set tentado_em = now() - interval '11 minutes'`)
    assert.match((await ana.pedir('PUT', '/voz', { bilhete })).corpo.erro, /limite grátis/)
    assert.equal(encerradas.length, 1)
    assert.deepEqual(await naSala(ana), [])
    assert.match((await bia.chamar({ canal: sala })).corpo.erro, /limite grátis/)
  })

  it('não deixa entrar sem saber quanto já foi gasto', async () => {
    falhar = 'uso'
    assert.equal((await ana.chamar({ canal: sala })).status, 400)
    assert.equal(abertas.length, 0)
  })

  it('não deixa ninguém preso na sala se a Cloudflare falhar', async () => {
    falhar = 'faixas'
    assert.equal((await ana.chamar({ canal: sala })).status, 500)
    assert.deepEqual(await naSala(ana), [])
  })

  it('fica desligada sem as chaves', async () => {
    const semVoz = entrar('76561197972611410', criarServidor(configuracao))
    assert.equal((await semVoz.pedir('GET', '/servidores')).corpo.voz, false)
    assert.match((await semVoz.chamar({ canal: sala })).corpo.erro, /não estão ligadas/)
  })
})

describe('Cloudflare Realtime', () => {
  const chaves = lerChavesDoEstudio((nome) => nome)!
  const pedidos: { endereco: string; metodo: string; chave: string; corpo: any }[] = []
  let resposta: unknown
  const cloudflare = criarEstudio(chaves, (async (endereco: string, o: RequestInit) => {
    const chave = (o.headers as Record<string, string>).Authorization!
    pedidos.push({ endereco, metodo: o.method!, chave, corpo: o.body ? JSON.parse(o.body as string) : undefined })
    return Response.json(resposta)
  }) as typeof fetch)
  beforeEach(() => void (pedidos.length = 0))

  it('precisa das quatro chaves', () => {
    assert.equal(lerChavesDoEstudio((nome) => (nome === 'CLOUDFLARE_LEITURA' ? undefined : nome)), null)
  })

  it('cria a sessão sem corpo e fecha à força o que estiver aberto', async () => {
    resposta = { sessionId: 's1' }
    assert.equal(await cloudflare.criarSessao(), 's1')
    assert.deepEqual(pedidos[0], {
      endereco: 'https://rtc.live.cloudflare.com/v1/apps/VOZ_APLICATIVO/sessions/new',
      metodo: 'POST',
      chave: 'Bearer VOZ_SEGREDO',
      corpo: undefined
    })
    resposta = { tracks: [{ mid: '0' }, { mid: '3' }] }
    await cloudflare.encerrar('s1')
    assert.deepEqual(pedidos.at(-1)!.corpo, { tracks: [{ mid: '0' }, { mid: '3' }], force: true })
  })

  it('soma o uso da voz e do TURN, e não confunde erro com zero', async () => {
    resposta = { data: { viewer: { accounts: [{ voz: [{ sum: { egressBytes: 7 } }], turn: [] }] } }, errors: null }
    assert.equal(await cloudflare.verUso(), 7)
    assert.equal(pedidos[0]!.chave, 'Bearer CLOUDFLARE_LEITURA')
    resposta = { data: null, errors: [{ message: 'sem permissão' }] }
    await assert.rejects(cloudflare.verUso())
  })
})
