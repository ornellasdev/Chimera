import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { OfertaNaTela, PaginaNaTela } from '../src/compartilhado/api'
import { LojaSteam } from '../src/main/loja-steam'
import { Pagina } from '../src/main/pagina'
import { formatarPreco, lerPreco } from '../src/renderer/src/formato'
import { compararOfertas } from '../src/renderer/src/ofertas'
import { criarPaginas, responderDaLoja } from './paginas-de-mentira.mjs'

const TODAS = { ordem: 'uteis', recomenda: null } as const
let abertos: string[] = []
let servidor: ReturnType<typeof criarPaginas>
let steam: (url: URL) => unknown

const criar = (mais = {}) =>
  new Pagina({
    loja: new LojaSteam(async (url) => {
      const dados = steam(new URL(url))
      return dados ? Response.json(dados) : new Response(null, { status: 503 })
    }),
    pedir: async (metodo, caminho, corpo) => {
      const url = new URL(caminho, 'http://x')
      return { ok: true, dados: servidor(metodo, url.pathname, url.searchParams, corpo) } as never
    },
    achar: (id) =>
      ({ 'steam:100': { nome: 'Farol', appId: '100' }, meu: { nome: 'FAROL do norte™', appId: null }, outro: { nome: 'Farol 2', appId: null } })[id] ?? null,
    abrir: async (endereco) => void abertos.push(endereco),
    ...mais
  })
const pronta = async (pedido: ReturnType<Pagina['ver']>) => {
  const resposta = await pedido
  if (!resposta.ok) throw new Error(resposta.erro)
  return resposta.pagina
}

beforeEach(() => {
  abertos = []
  servidor = criarPaginas()
  steam = (url) => responderDaLoja(url)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('página do jogo', () => {
  it('lê a página da loja, com a edição comum primeiro', async () => {
    const pagina = (await pronta(criar({ midia: (e: string) => `capa:${e.split('/').pop()}` }).ver('steam:100')))!
    expect(pagina).toMatchObject({
      appId: '100',
      nome: 'Farol',
      capa: 'capa:capa.jpg',
      generos: ['Aventura', 'Mistério', 'Mundo aberto'],
      gratis: false,
      notaDaSteam: { total: 1250, positivas: 94 },
      trailers: [{ nome: 'Trailer de lançamento', imagem: 'capa:trailer.jpg', video: 'capa:trailer.m3u8' }]
    })
    expect(pagina.edicoes).toEqual([
      { nome: 'Farol', preco: { centavos: 14990, cheio: 14990, desconto: 0 }, ate: null },
      { nome: 'Farol Edição Completa', preco: { centavos: 19990, cheio: 24990, desconto: 20 }, ate: '2027-01-15T08:00:00.000Z' }
    ])
    expect(pagina.capturas).toHaveLength(5)
    expect(pagina.capturas[0]).toEqual({ miniatura: 'capa:tela0.600x338.jpg', inteira: 'capa:tela0.jpg' })
    expect(JSON.stringify(pagina.capturas)).not.toContain('adulta')
  })

  it('só liga um jogo de outra loja à Steam se o nome for o mesmo', async () => {
    const pagina = criar()
    expect((await pronta(pagina.ver('meu')))?.appId).toBe('900')
    expect(await pronta(pagina.ver('outro'))).toBeNull()
    expect(await pagina.ver('sumiu')).toMatchObject({ ok: false })
  })

  it('acha o jogo pelo nome em inglês ou em português, seja qual for o da loja', async () => {
    // No Brasil, a loja chama The Plucky Squire de O Escudeiro Valente.
    steam = (url) => {
      if (!url.pathname.includes('SearchSuggestions')) return responderDaLoja(url)
      const { language } = JSON.parse(url.searchParams.get('input_json')!).context
      const name = language === 'english' ? 'The Plucky Squire' : 'O Escudeiro Valente'
      return { response: { store_items: [{ success: 1, appid: 100, name }] } }
    }
    const achar = (nome: string) => criar({ achar: () => ({ nome, appId: null }) }).conquistas('meu')
    for (const nome of ['The Plucky Squire', 'O Escudeiro Valente']) {
      expect(await achar(nome)).toMatchObject({ ok: true, lista: { secretas: 1, conquistas: { length: 2 } } })
    }
    expect(await achar('Plucky')).toEqual({ ok: true, lista: null })
  })

  it('mostra as conquistas da Steam sem contar as secretas, e vê uma nova na consulta seguinte', async () => {
    const publicadas = [
      { internal_name: 'luz', localized_name: 'Luz', localized_desc: 'Acenda.', icon: 'a.jpg', player_percent_unlocked: '8.2', hidden: false },
      { internal_name: 'fim', localized_name: 'O fim', localized_desc: 'Segredo.', icon: 'b.jpg', player_percent_unlocked: '1', hidden: true },
      { internal_name: 'antiga', localized_name: 'Antiga', localized_desc: '', icon: '', player_percent_unlocked: '1', hidden: false, archived: true }
    ]
    steam = (url) => (url.pathname.includes('GetGameAchievements') ? { response: { achievements: publicadas } } : responderDaLoja(url))
    const midia = (e: string) => `capa:${e.split('/').pop()}`
    const pagina = criar({ midia })
    const luz = { nome: 'Luz', descricao: 'Acenda.', icone: 'capa:a.jpg', raridade: 8.2, feita: false, feitaEm: null }
    const antes = await pagina.conquistas('meu')
    expect(antes).toEqual({ ok: true, lista: { automatica: false, conquistas: [luz], secretas: 1 } })
    expect(JSON.stringify(antes)).not.toContain('Segredo')
    publicadas.push({ internal_name: 'nova', localized_name: 'Nova', localized_desc: '', icon: '', player_percent_unlocked: '', hidden: false })
    expect(await pagina.conquistas('meu')).toMatchObject({
      lista: { conquistas: [luz, { nome: 'Nova', descricao: null, icone: null, raridade: null }] }
    })
    // Uma secreta que o save já provou deixa de ser segredo.
    const fim = { nome: 'O fim', descricao: null, icone: null, raridade: null, feitaEm: '2026-01-01T00:00:00.000Z' }
    const lendo = criar({ midia, doSave: async () => ({ appId: '900', total: 3, feitas: { fim } }) })
    expect(await lendo.conquistas('meu')).toMatchObject({
      lista: { automatica: true, secretas: 0, conquistas: [luz, { nome: 'O fim', feita: true, feitaEm: fim.feitaEm }, {}] }
    })
    expect(await pagina.conquistas('outro')).toEqual({ ok: true, lista: null })
    steam = () => null
    expect(await pagina.conquistas('meu')).toMatchObject({ ok: false })
    expect(await pagina.conquistas('sumiu')).toMatchObject({ ok: false })
  })

  it('explica quando a Steam não responde, e tenta de novo depois', async () => {
    const pagina = criar()
    steam = () => null
    expect(await pagina.ver('steam:100')).toMatchObject({ ok: false, erro: /Steam não respondeu/ })
    steam = (url) => responderDaLoja(url)
    expect(await pagina.ver('steam:100')).toMatchObject({ ok: true })
  })

  it('mostra as análises da Steam sem as marcas e sem o nome de ninguém', async () => {
    const resposta = await criar().analisesDaSteam('100', TODAS)
    if (!resposta.ok) throw new Error()
    expect(resposta.analises[1]).toMatchObject({
      autor: null, spoiler: true, texto: 'No fim, o faroleiro era o irmão dela.', segundos: 72_000, uteis: 9
    })
    expect(resposta.proxima).toBeNull()
    const so = await criar().analisesDaSteam('100', { ordem: 'novas', recomenda: false })
    expect(so).toMatchObject({ analises: [{ recomenda: false }] })
  })

  it('escreve, vota e lê as análises do Kymera', async () => {
    const pagina = criar()
    await pagina.escreverAnalise('100', { recomenda: true, texto: 'Bom.', spoiler: false, segundos: null })
    await pagina.votar('3', true)
    const vista = await pagina.analises('100', { ordem: 'uteis', recomenda: false }, 0)
    expect(vista).toMatchObject({ total: 4, recomendam: 3, minha: { id: '9', texto: 'Bom.' }, analises: [{ id: '3', uteis: 19, util: true }] })
  })

  it('avisa quando o preço chega aonde a pessoa queria', async () => {
    const pagina = criar()
    await pagina.criarAlerta('100', 15000)
    await pagina.criarAlerta('900', 5000)
    expect(await pagina.verAlertas()).toMatchObject({
      alertas: [
        { appId: '100', chegou: true, preco: { centavos: 14990 } },
        { appId: '900', nome: 'Farol do Norte', chegou: false }
      ]
    })
  })

  it('só abre endereços conhecidos', async () => {
    const pagina = criar({ noProgramaDaSteam: () => true })
    const endereco = 'https://gg.deals/game/farol/'
    expect(await pagina.abrirFora({ tipo: 'oferta', endereco })).toMatchObject({ ok: false })
    await pagina.outrasLojas('100')
    await pagina.abrirFora({ tipo: 'oferta', endereco })
    await pagina.abrirFora({ tipo: 'mod', id: '12' })
    await pagina.abrirFora({ tipo: 'playstation', nome: 'Farol & Mar' })
    expect(abertos).toEqual([
      endereco,
      'steam://openurl/https://steamcommunity.com/sharedfiles/filedetails/?id=12',
      'https://store.playstation.com/pt-br/search/Farol%20%26%20Mar'
    ])
    for (const lugar of [{ tipo: 'steam', appId: '1/../x' }, { tipo: 'file' }, null, 'https://x']) {
      expect(await pagina.abrirFora(lugar as never)).toMatchObject({ ok: false })
    }
    expect(abertos).toHaveLength(3)
    expect(await pagina.verDaLoja('1&x')).toMatchObject({ ok: false })
  })
})

describe('preços', () => {
  it('compara as lojas e só marca a melhor em reais', () => {
    const preco = { centavos: 15000, cheio: 15000, desconto: 0 }
    const pagina = { appId: '100', edicoes: [{ nome: 'Farol', preco, ate: null }] } as unknown as PaginaNaTela
    const oferta = (loja: string, centavos: number, moeda = 'BRL'): OfertaNaTela => ({
      loja, centavos, cheio: centavos, desconto: 0, moeda, endereco: `https://${loja}`
    })
    const lojas = compararOfertas(pagina, [oferta('Cara', 16000), oferta('Dólar', 100, 'USD'), oferta('Boa', 9000)])
    expect(lojas.map((o) => [o.loja, o.melhor])).toEqual([['Boa', true], ['Steam', false], ['Cara', false], ['Dólar', false]])
    // O mesmo preço não faz da outra a melhor.
    expect(compararOfertas(pagina, [oferta('Igual', 15000)])[0]).toMatchObject({ loja: 'Steam', melhor: true })
    // Sem outra em reais, não há o que comparar.
    expect(compararOfertas(pagina, [oferta('Dólar', 100, 'USD')]).some((o) => o.melhor)).toBe(false)
  })

  it('escreve e lê valores em reais', () => {
    expect(formatarPreco(123456).replace(/\s/g, ' ')).toBe('R$ 1.234,56')
    const lidos = ['89,90', 'R$ 1.200', '1.200,5', '89.90', '60', '', 'abc', '1,234', '-5'].map(lerPreco)
    expect(lidos).toEqual([8990, 120000, 120050, 8990, 6000, null, null, null, null])
  })
})
