import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resumir } from '../src/compartilhado/anexos'
import { Anexos } from '../src/main/anexos'
import { buscarNoKlipy } from './anexos-de-mentira.mjs'

let pedidos: URL[] = []
let responder: (url: URL) => Response
const aoMudar = vi.fn()
const pedir = vi.fn(async () => ({ ok: true, dados: { id: 'a' } }) as never)
const criar = () =>
  new Anexos({
    pedir,
    aoMudar,
    buscar: async (endereco) => {
      const url = new URL(endereco)
      pedidos.push(url)
      return responder(url)
    }
  })
const comGifs = () => {
  const anexos = criar()
  anexos.receber({ imagens: true, gifs: 'chave-do-klipy' })
  return anexos
}
const achar = async (anexos: Anexos, busca: string, pagina = 1) => {
  const resultado = await anexos.buscarGifs(busca, pagina)
  if (!resultado.ok) throw new Error(resultado.erro)
  return resultado
}

beforeEach(() => {
  pedidos = []
  responder = (url) => Response.json(buscarNoKlipy(url.href) ?? { result: false }, { status: buscarNoKlipy(url.href) ? 200 : 404 })
  vi.clearAllMocks()
})

describe('anexos', () => {
  it('só oferece o que o servidor diz que aceita', async () => {
    const anexos = criar()
    expect(await anexos.ver()).toEqual({ imagens: false, gifs: false })
    // Um servidor antigo não diz nada.
    anexos.receber({})
    expect(aoMudar).toHaveBeenLastCalledWith({ imagens: false, gifs: false })
    anexos.receber({ imagens: true, gifs: 'chave' })
    expect(aoMudar).toHaveBeenLastCalledWith({ imagens: true, gifs: true })
    expect(await criar().buscarGifs('oi', 1)).toMatchObject({ ok: false })
    expect(pedidos).toHaveLength(0)
  })

  it('busca direto no KLIPY, sem dizer quem é a pessoa', async () => {
    const { gifs, temMais } = await achar(comGifs(), '  gato feliz ')
    const [url] = pedidos
    expect(url!.origin + url!.pathname).toBe('https://api.klipy.com/api/v1/chave-do-klipy/gifs/search')
    expect(Object.fromEntries(url!.searchParams)).toEqual({
      q: 'gato feliz', page: '1', per_page: '24', locale: 'br', content_filter: 'high', format_filter: 'webp,gif'
    })
    expect(temMais).toBe(true)
    expect(gifs).toHaveLength(24)
    // O endereço fica como veio, com tudo depois do `?`.
    expect(gifs[0]).toEqual({
      id: '1-0',
      descricao: 'gato feliz 1',
      endereco: 'https://static.klipy.com/ii/gato%20feliz-1-0/md.webp?ct=g',
      largura: 498,
      altura: 280,
      previa: { endereco: 'https://static.klipy.com/ii/gato%20feliz-1-0/sm.webp?ct=g', largura: 249, altura: 140 }
    })
  })

  it('sem busca, mostra os do momento, e a mesma busca não gasta outro pedido', async () => {
    const anexos = comGifs()
    await achar(anexos, '')
    expect(pedidos[0]!.pathname).toMatch(/\/gifs\/trending$/)
    await achar(anexos, '')
    expect(pedidos).toHaveLength(1)
    expect((await achar(anexos, '', 3)).temMais).toBe(false)
    expect(pedidos).toHaveLength(2)
  })

  it('pula os anúncios e o que vier sem imagem', async () => {
    const webp = { url: 'https://static.klipy.com/a.webp', width: 100, height: 50 }
    responder = () =>
      Response.json({
        result: true,
        data: {
          data: [
            { slug: 'anuncio', type: 'ad', file: { md: { webp }, sm: { webp } } },
            { slug: 'vazio', type: 'gif', file: {} },
            { slug: 'so-gif', type: 'gif', file: { xs: { gif: webp } } },
            null
          ]
        }
      })
    expect((await achar(comGifs(), 'x')).gifs.map((g) => g.id)).toEqual(['so-gif'])
  })

  it('explica as falhas, tenta de novo e não registra a chave', async () => {
    const registro = vi.spyOn(console, 'error').mockImplementation(() => {})
    const anexos = comGifs()
    expect(await anexos.buscarGifs('falhe', 1)).toMatchObject({ ok: false, erro: expect.stringContaining('KLIPY') })
    responder = (url) => {
      throw new Error(`Não abriu ${url.href}`)
    }
    expect(await anexos.buscarGifs('gato', 1)).toMatchObject({ ok: false })
    expect(registro.mock.calls.flat().join(' ')).not.toContain('chave-do-klipy')
    responder = () => new Response('', { status: 429 })
    expect(await anexos.buscarGifs('gato', 1)).toMatchObject({ ok: false, erro: expect.stringContaining('daqui a pouco') })
    responder = (url) => Response.json(buscarNoKlipy(url.href))
    expect((await achar(anexos, 'gato')).gifs).toHaveLength(24)
  })

  it('guarda a imagem na conta', async () => {
    expect(await criar().guardarImagem({ imagem: 'AAAA', previa: null })).toEqual({ ok: true, id: 'a' })
    expect(pedir).toHaveBeenCalledWith('POST', '/imagens', { imagem: 'AAAA', previa: null })
  })

  it('resume a mensagem onde só cabe texto', () => {
    expect(resumir({ texto: 'oi', anexo: 'imagem' })).toBe('oi')
    expect(resumir({ texto: '', anexo: 'imagem' })).toBe('Imagem')
    expect(resumir({ texto: '', anexo: 'gif' })).toBe('GIF')
    expect(resumir({ texto: '', imagens: [{}] })).toBe('Imagem')
    expect(resumir({ texto: '', gif: {} })).toBe('GIF')
  })
})
