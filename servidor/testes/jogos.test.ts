import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { after, before, beforeEach, describe, it, mock } from 'node:test'
import { criarPrecos } from '../supabase/functions/kymera/precos.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const VERIFICADOR = 'v'.repeat(43)
const DESAFIO = createHash('sha256').update(VERIFICADOR).digest('base64url')
const NOMES: Record<string, string> = { 1: 'Ana', 2: 'Bia', 3: 'Caio' }

/** Consultas de mods que chegaram à Steam. */
let consultas: URLSearchParams[] = []
const buscar = (async (entrada: string | URL) => {
  const { pathname, searchParams } = new URL(entrada)
  if (pathname.includes('QueryFiles')) {
    consultas.push(searchParams)
    const mod = { result: 1, publishedfileid: '9', title: 'Mapa novo', short_description: ' Uma ilha. ', preview_url: 'https://i/a.jpg', subscriptions: 5 }
    return Response.json({
      response: { total: 3, publishedfiledetails: [mod, { result: 9 }, { ...mod, maybe_inappropriate_sex: true }] }
    })
  }
  const id = searchParams.get('steamids')!
  return Response.json({ response: { players: [{ personaname: NOMES[id.at(-1)!], avatarfull: 'https://a/a.jpg' }] } })
}) as typeof fetch
const configuracao = { chaveSteam: 'x', segredo: SEGREDO, enderecoPublico: 'https://kymera.exemplo/api', banco, buscar }
const app = criarServidor(configuracao)

const pedir = async (token: string, method: string, caminho: string, corpo?: unknown, servidor = app) => {
  const resposta = await servidor.request(`/kymera${caminho}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
    ...(corpo !== undefined && { body: JSON.stringify(corpo) })
  })
  return { status: resposta.status, corpo: (await resposta.json()) as any }
}
const codigo = (provedor: string, sujeito: string) =>
  new Selo(SEGREDO).criar('codigo', { provedor, sujeito, desafio: DESAFIO }, 60)
const noPainel = (sql: string) => pg.exec(`reset role; ${sql}; set role service_role`)

interface Pessoa {
  id: string
  token: string
  eu(method: string, caminho: string, corpo?: unknown): ReturnType<typeof pedir>
}
async function pessoa(provedor: string, sujeito: string): Promise<Pessoa> {
  const { corpo } = await pedir('', 'POST', '/sessao', { codigo: codigo(provedor, sujeito), verificador: VERIFICADOR })
  const eu: Pessoa['eu'] = (method, caminho, dados) => pedir(corpo.token, method, `/eu${caminho}`, dados)
  return { token: corpo.token, eu, id: (await eu('GET', '/perfil')).corpo.id }
}
const steam = (n: number) => pessoa('steam', `7656119797261140${n}`)

describe('jogos', () => {
  let ana: Pessoa, bia: Pessoa, caio: Pessoa
  const escrever = (quem: Pessoa, recomenda: boolean, texto: string, mais = {}) =>
    quem.eu('PUT', '/jogos/100/analise', { recomenda, texto, ...mais })
  const ver = async (quem: Pessoa, filtro = '') => (await quem.eu('GET', `/jogos/100/analises${filtro}`)).corpo
  const textos = async (quem: Pessoa, filtro = '') => (await ver(quem, filtro)).analises.map((a: any) => a.texto)

  before(() => montarBanco())
  after(() => pg.close())
  beforeEach(async () => {
    await limparBanco()
    consultas = []
    ana = await steam(1)
    bia = await steam(2)
    caio = await steam(3)
  })

  it('guarda uma análise por pessoa e conta quem recomenda', async () => {
    assert.deepEqual(await ver(ana), { total: 0, recomendam: 0, minha: null, analises: [] })
    await escrever(bia, true, ' Lindo.\n\n\n\nJogue. ', { segundos: 3600, spoiler: true })
    await escrever(caio, true, 'Primeira versão')
    await escrever(caio, false, 'Cansa.', { segundos: -1 })
    const { total, recomendam, minha, analises } = await ver(ana)
    assert.deepEqual([total, recomendam, minha, analises.length], [2, 1, null, 2])
    const daBia = analises.find((a: any) => a.autor.nome === 'Bia')
    const { id: _, em: __, ...resto } = daBia
    assert.deepEqual(resto, {
      recomenda: true, texto: 'Lindo.\n\nJogue.', spoiler: true, segundos: 3600, mudouEm: null, minha: false,
      autor: { id: bia.id, nome: 'Bia', avatar: 'https://a/a.jpg', verificacao: null }, uteis: 0, util: false
    })
    // A própria vem separada, para aparecer sempre no começo.
    const paraCaio = await ver(caio)
    assert.equal(paraCaio.minha.texto, 'Cansa.')
    assert.equal(paraCaio.minha.segundos, null)
    assert.ok(paraCaio.minha.mudouEm)
    assert.equal(paraCaio.analises.length, 1)
    assert.deepEqual(await textos(ana, '?recomenda=nao'), ['Cansa.'])
    assert.equal((await ana.eu('GET', '/jogos/200/analises')).corpo.total, 0)
  })

  it('ordena pelos votos, que ninguém dá à própria análise', async () => {
    await escrever(bia, true, 'Da Bia')
    await escrever(caio, true, 'Do Caio')
    assert.deepEqual(await textos(ana), ['Do Caio', 'Da Bia'])
    const { id } = (await ver(bia)).minha
    for (const _ of [1, 2]) assert.equal((await ana.eu('PUT', `/analises/${id}/voto`, { util: true })).status, 200)
    assert.equal((await bia.eu('PUT', `/analises/${id}/voto`, { util: true })).status, 404)
    const [primeira] = (await ver(ana)).analises
    assert.deepEqual([primeira.texto, primeira.uteis, primeira.util], ['Da Bia', 1, true])
    assert.deepEqual(await textos(ana, '?ordem=novas'), ['Do Caio', 'Da Bia'])
    await ana.eu('PUT', `/analises/${id}/voto`, { util: false })
    assert.equal((await ver(ana)).analises[1].uteis, 0)
    assert.deepEqual(await textos(ana, '?pular=1'), ['Da Bia'])
  })

  it('só deixa apagar a própria análise, e a administração apaga qualquer uma', async () => {
    await escrever(bia, true, 'Da Bia')
    const { id } = (await ver(bia)).minha
    assert.equal((await ana.eu('DELETE', `/analises/${id}`)).status, 404)
    await noPainel(`update public.pessoas set administra = true where id = '${ana.id}'`)
    assert.equal((await ana.eu('DELETE', `/analises/${id}`)).status, 200)
    await escrever(bia, true, 'De novo')
    assert.equal((await bia.eu('DELETE', `/analises/${(await ver(bia)).minha.id}`)).status, 200)
    assert.equal((await ver(ana)).total, 0)
  })

  it('esconde as análises de contas suspensas e apaga as de contas apagadas', async () => {
    await escrever(bia, true, 'Da Bia')
    await escrever(caio, true, 'Do Caio')
    await noPainel(`update public.pessoas set suspensa_em = now() where id = '${bia.id}'`)
    assert.deepEqual(await textos(ana), ['Do Caio'])
    await caio.eu('DELETE', '')
    assert.equal((await ver(ana)).total, 0)
  })

  it('recusa pedidos inválidos', async () => {
    assert.equal((await escrever(ana, true, ' \n ')).status, 400)
    assert.equal((await ana.eu('PUT', '/jogos/100/analise', { texto: 'Oi' })).status, 400)
    for (const jogo of ['0', 'x', '12345678901']) {
      assert.equal((await ana.eu('GET', `/jogos/${jogo}/analises`)).status, 400)
      assert.equal((await ana.eu('GET', `/jogos/${jogo}/mods`)).status, 400)
    }
    assert.equal((await ana.eu('DELETE', '/analises/x')).status, 404)
    assert.equal((await ana.eu('PUT', '/analises/x/voto', { util: true })).status, 404)
    assert.equal((await pedir('', 'GET', '/eu/jogos/100/analises')).status, 401)
  })

  it('guarda até 50 alertas de preço por pessoa', async () => {
    const alertar = (jogo: number, centavos: unknown) => ana.eu('PUT', `/jogos/${jogo}/alerta`, { centavos })
    for (const errado of [0, 1.5, '10', null]) assert.equal((await alertar(100, errado)).status, 400)
    for (let jogo = 1; jogo <= 50; jogo++) assert.equal((await alertar(jogo, 1000)).status, 200)
    assert.equal((await alertar(51, 1000)).status, 400)
    // Mudar um que já existe continua valendo.
    assert.equal((await alertar(50, 900)).status, 200)
    await ana.eu('DELETE', '/jogos/1/alerta')
    const { alertas } = (await ana.eu('GET', '/alertas')).corpo
    assert.equal(alertas.length, 49)
    assert.deepEqual(alertas.at(-1), { jogo: '50', centavos: 900 })
    assert.deepEqual((await bia.eu('GET', '/alertas')).corpo, { alertas: [] })
  })

  it('traz as análises, os votos e os alertas ao juntar contas', async () => {
    const outra = await pessoa('epic', 'epic-da-ana')
    await escrever(bia, true, 'Da Bia')
    await escrever(outra, true, 'Da outra conta')
    await escrever(ana, true, 'Da Ana')
    await outra.eu('PUT', '/jogos/200/analise', { recomenda: true, texto: 'Só da outra' })
    const daBia = (await ver(bia)).minha.id
    const daAna = (await ver(ana)).minha.id
    await outra.eu('PUT', `/analises/${daBia}/voto`, { util: true })
    await outra.eu('PUT', `/analises/${daAna}/voto`, { util: true })
    await outra.eu('PUT', '/jogos/200/alerta', { centavos: 500 })
    const juntar = { codigo: codigo('epic', 'epic-da-ana'), verificador: VERIFICADOR, juntar: true }
    assert.equal((await ana.eu('POST', '/logins', juntar)).status, 200)
    const { total, minha, analises } = await ver(ana)
    assert.deepEqual([total, minha.texto, minha.uteis], [2, 'Da Ana', 0])
    assert.deepEqual([analises[0].uteis, analises[0].util], [1, true])
    assert.equal((await ana.eu('GET', '/jogos/200/analises')).corpo.minha.texto, 'Só da outra')
    assert.deepEqual((await ana.eu('GET', '/alertas')).corpo.alertas, [{ jogo: '200', centavos: 500 }])
  })

  it('lista os mods da Oficina, sem os adultos', async () => {
    const { corpo } = await ana.eu('GET', '/jogos/100/mods?busca=mapa&pagina=2')
    assert.deepEqual(corpo, {
      total: 3,
      mods: [{ id: '9', nome: 'Mapa novo', resumo: 'Uma ilha.', imagem: 'https://i/a.jpg', inscritos: 5 }]
    })
    const [pedido] = consultas
    assert.deepEqual([pedido!.get('appid'), pedido!.get('search_text'), pedido!.get('page')], ['100', 'mapa', '2'])
  })

  it('procura o menor preço das outras lojas só com a chave do GG.deals', async () => {
    assert.deepEqual((await ana.eu('GET', '/jogos/100/precos')).corpo, { ofertas: null })
    const pedidos: URL[] = []
    let fora: (() => Response) | null = null
    const jogo = (currentRetail: string | null) => ({
      title: 'Farol', url: 'https://gg.deals/game/farol/',
      prices: { currentRetail, currentKeyshops: '1.00', historicalRetail: '2.00', historicalKeyshops: '0.50', currency: 'BRL' }
    })
    const ggDeals = (async (url: string) => {
      pedidos.push(new URL(url))
      if (fora) return fora()
      return Response.json({ success: true, data: { 100: jogo('139.90'), 200: jogo(null), 201: null } })
    }) as typeof fetch
    const comChave = criarServidor({ ...configuracao, precos: criarPrecos(' chave-secreta\n', ggDeals) })
    const precos = (id: number) => pedir(ana.token, 'GET', `/eu/jogos/${id}/precos`, undefined, comChave)
    assert.deepEqual((await precos(100)).corpo, {
      ofertas: [{
        loja: 'GG.deals', centavos: 13990, cheio: 13990, desconto: 0, moeda: 'BRL', endereco: 'https://gg.deals/game/farol/'
      }]
    })
    assert.equal(pedidos[0]!.searchParams.get('key'), 'chave-secreta')
    assert.equal(pedidos[0]!.searchParams.get('region'), 'br')
    assert.equal(pedidos[0]!.searchParams.get('ids'), '100')
    for (const id of [200, 201]) assert.deepEqual((await precos(id)).corpo, { ofertas: [] })

    // Nem uma falha de rede, que traz o endereço do pedido, põe a chave no registro.
    const registro = mock.method(console, 'error', () => {})
    fora = () => { throw new TypeError(`falhou: ${pedidos.at(-1)}`) }
    assert.equal((await precos(300)).status, 502)
    fora = () => Response.json({ success: false, data: { message: 'Limite da chave-secreta' } }, { status: 429 })
    assert.equal((await precos(300)).status, 502)
    assert.equal(registro.mock.callCount(), 2)
    assert.ok(registro.mock.calls.every((c) => !c.arguments.map(String).join().includes('chave-secreta')))
    assert.match(String(registro.mock.calls[1]!.arguments[1]), /resposta 429: Limite da \[chave\]/)
    registro.mock.restore()
    // A resposta de antes continua valendo.
    assert.equal((await precos(100)).status, 200)
  })
})
