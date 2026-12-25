import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import { limpar, limparTexto, type Variaveis } from './contas.ts'
import { Memoria } from './memoria.ts'
import type { Precos } from './precos.ts'
import { idiomaDe } from './idioma.ts'
import type { ApiSteam, ModsDaOficina } from './steam.ts'

const LETRAS_NA_ANALISE = 2000
const MINUTO_MS = 60_000

/** Número de um jogo na loja da Steam. */
const JOGO = /^[1-9]\d{0,9}$/
const inteiro = (valor: unknown, minimo: number, maximo: number): valor is number =>
  Number.isSafeInteger(valor) && (valor as number) >= minimo && (valor as number) <= maximo

/** O que a página de um jogo mostra e que passa pelo Kymera: análises, alertas, preços de fora da Steam e mods. */
export function rotasDeJogos(banco: Banco, steam: ApiSteam, precos: Precos | null) {
  const app = new Hono<{ Variables: Variaveis }>()
  const ofertas = new Memoria<Awaited<ReturnType<Precos['ofertas']>>>(60 * MINUTO_MS)
  const mods = new Memoria<ModsDaOficina>(10 * MINUTO_MS)

  app.use('/jogos/:jogo/*', async (c, next) => {
    if (!JOGO.test(c.req.param('jogo'))) return c.json({ erro: 'Jogo inválido.' }, 400)
    await next()
  })

  app.get('/jogos/:jogo/analises', async (c) => {
    const { ordem, recomenda, pular } = c.req.query()
    return c.json(
      await banco('ver_analises', {
        p_eu: (await c.get('conta')()).id,
        p_jogo: c.req.param('jogo'),
        p_ordem: ordem === 'novas' ? 'novas' : 'uteis',
        p_recomenda: recomenda === 'sim' ? true : recomenda === 'nao' ? false : null,
        p_pular: /^\d{1,6}$/.test(pular ?? '') ? Number(pular) : 0
      })
    )
  })

  app.put('/jogos/:jogo/analise', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const texto = limparTexto(corpo?.texto, LETRAS_NA_ANALISE)
    if (!texto) return c.json({ erro: 'Escreva o que você achou do jogo.' }, 400)
    if (typeof corpo.recomenda !== 'boolean') return c.json({ erro: 'Diga se você recomenda o jogo.' }, 400)
    await banco('escrever_analise', {
      p_eu: (await c.get('conta')()).id,
      p_jogo: c.req.param('jogo'),
      p_recomenda: corpo.recomenda,
      p_texto: texto,
      p_spoiler: corpo.spoiler === true,
      p_segundos: inteiro(corpo.segundos, 1, 1e10) ? corpo.segundos : null
    })
    return c.json({ ok: true })
  })

  app.use('/analises/:id/*', async (c, next) => {
    if (!JOGO.test(c.req.param('id'))) return c.json({ erro: 'Essa análise não existe mais.' }, 404)
    await next()
  })

  app.delete('/analises/:id', async (c) => {
    const apagada = await banco('apagar_analise', { p_eu: (await c.get('conta')()).id, p_id: c.req.param('id') })
    return apagada ? c.json({ ok: true }) : c.json({ erro: 'Essa análise não existe mais.' }, 404)
  })

  app.put('/analises/:id/voto', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const pedido = { p_eu: (await c.get('conta')()).id, p_id: c.req.param('id'), p_util: corpo?.util === true }
    return (await banco('votar_na_analise', pedido)) ? c.json({ ok: true }) : c.json({ erro: 'Essa análise não existe mais.' }, 404)
  })

  app.get('/alertas', async (c) => c.json({ alertas: await banco('listar_alertas', { p_eu: (await c.get('conta')()).id }) }))

  app.put('/jogos/:jogo/alerta', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    if (!inteiro(corpo?.centavos, 1, 10_000_000)) return c.json({ erro: 'Escolha um preço.' }, 400)
    const pedido = { p_eu: (await c.get('conta')()).id, p_jogo: c.req.param('jogo'), p_centavos: corpo.centavos }
    return (await banco('criar_alerta', pedido))
      ? c.json({ ok: true })
      : c.json({ erro: 'Você chegou ao limite de 50 alertas.' }, 400)
  })

  app.delete('/jogos/:jogo/alerta', async (c) => {
    await banco('apagar_alerta', { p_eu: (await c.get('conta')()).id, p_jogo: c.req.param('jogo') })
    return c.json({ ok: true })
  })

  /** `ofertas` é `null` enquanto o servidor não tiver a chave do GG.deals. */
  app.get('/jogos/:jogo/precos', async (c) => {
    if (!precos) return c.json({ ofertas: null })
    const jogo = c.req.param('jogo')
    try {
      return c.json({ ofertas: await ofertas.obter(jogo, () => precos.ofertas(jogo)) })
    } catch (erro) {
      console.error('Preços:', erro)
      return c.json({ erro: 'Os preços das outras lojas não responderam. Tente de novo em alguns minutos.' }, 502)
    }
  })

  /** Mods do jogo na Oficina da Steam. */
  app.get('/jogos/:jogo/mods', async (c) => {
    const jogo = c.req.param('jogo')
    const busca = limpar(c.req.query('busca'), 60)
    const pagina = /^[1-9]\d?$/.test(c.req.query('pagina') ?? '') ? Number(c.req.query('pagina')) : 1
    const idioma = idiomaDe(c)
    return c.json(await mods.obter(`${idioma}:${jogo}:${pagina}:${busca}`, () => steam.mods(jogo, busca, pagina, idioma)))
  })

  return app
}
