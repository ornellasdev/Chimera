import { createHash } from 'node:crypto'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import { rotasDeAmigos } from './amigos.ts'
import type { Banco } from './banco.ts'
import { Memoria } from './memoria.ts'
import { Selo } from './selo.ts'
import {
  ApiSteam,
  conferirLogin,
  enderecoDeLogin,
  ErroSteam,
  type Conquista,
  type Conquistas,
  type Icones,
  type JogoDaConta,
  type PerfilSteam
} from './steam.ts'

/** Nome da função, que o Supabase mantém no começo do caminho. */
export const PREFIXO = '/kymera'

const MINUTO = 60
const DIA = 24 * 60 * MINUTO

const VALIDADE = { estado: 15 * MINUTO, codigo: 2 * MINUTO, sessao: 90 * DIA }

/** De 1 a 20 jogos separados por vírgula, porque cada um é uma consulta à Steam. */
const LISTA_DE_JOGOS = /^\d{1,10}(,\d{1,10}){0,19}$/

export interface Configuracao {
  chaveSteam: string
  segredo: string
  /** Endereço em que a internet vê este servidor, sem barra no fim. */
  enderecoPublico: string
  banco: Banco
  buscar?: typeof fetch
}

const falha = (status: 400 | 401 | 502, erro: string) =>
  new HTTPException(status, { res: Response.json({ erro }, { status }) })

export function criarServidor({ chaveSteam, segredo, enderecoPublico, banco, buscar = fetch }: Configuracao) {
  const selo = new Selo(segredo)
  const steam = new ApiSteam(chaveSteam, buscar)
  const perfis = new Memoria<PerfilSteam>(5 * MINUTO * 1000)
  const jogos = new Memoria<JogoDaConta[] | null>(5 * MINUTO * 1000)
  const conquistas = new Memoria<Conquistas | null>(5 * MINUTO * 1000, 5000)
  const detalhes = new Memoria<Conquista[]>(5 * MINUTO * 1000)
  const icones = new Memoria<Map<string, Icones>>(DIA * 1000)
  const perfil = (id: string) => perfis.obter(id, () => steam.perfil(id))
  const volta = new URL(`${enderecoPublico}/entrar/volta`)

  const app = new Hono<{ Variables: { steamId: string } }>().basePath(PREFIXO)
  app.use(secureHeaders({ referrerPolicy: 'no-referrer' }))
  app.use(bodyLimit({ maxSize: 8 * 1024 }))
  app.use(async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
  })
  app.onError((erro, c) => {
    if (erro instanceof HTTPException) return erro.getResponse()
    if (erro instanceof ErroSteam) {
      console.error('Steam:', erro.message)
      return c.json({ erro: 'A Steam não respondeu. Tente de novo em alguns minutos.' }, 502)
    }
    console.error(erro)
    return c.json({ erro: 'O servidor falhou.' }, 500)
  })

  /** Diz também se a chave da Steam já foi configurada, sem mostrá-la. */
  app.get('/saude', (c) => c.json({ ok: chaveSteam !== '' }, chaveSteam ? 200 : 503))

  /*
   * Login. O aplicativo abre /entrar no navegador e espera em 127.0.0.1:porta. O código que volta
   * só vira sessão com o verificador, que nunca sai do aplicativo (o mesmo princípio do PKCE).
   */
  app.get('/entrar', (c) => {
    const porta = c.req.query('porta') ?? ''
    const desafio = c.req.query('desafio') ?? ''
    const portaValida = /^\d{4,5}$/.test(porta) && Number(porta) >= 1024 && Number(porta) <= 65535
    if (!portaValida || !/^[\w-]{43}$/.test(desafio)) {
      return c.text('Abra o login pelo aplicativo Kymera.', 400)
    }
    const destino = new URL(volta)
    destino.searchParams.set('estado', selo.criar('estado', { porta, desafio }, VALIDADE.estado))
    return c.redirect(enderecoDeLogin(destino.href))
  })

  app.get('/entrar/volta', async (c) => {
    const parametros = new URL(c.req.url).searchParams
    const texto = parametros.get('estado') ?? ''
    const estado = selo.ler('estado', texto)
    if (!estado) return c.text('Este login venceu. Volte ao Kymera e tente de novo.', 400)

    const local = new URL(`http://127.0.0.1:${estado.porta}/`)
    if (parametros.get('openid.mode') === 'cancel') {
      local.searchParams.set('erro', 'cancelado')
      return c.redirect(local.href)
    }
    const esperada = new URL(volta)
    esperada.searchParams.set('estado', texto)
    const steamId = await conferirLogin(parametros, esperada.href, buscar)
    if (!steamId) return c.text('A Steam não confirmou o login. Volte ao Kymera e tente de novo.', 400)

    const codigo = selo.criar('codigo', { steamId, desafio: estado.desafio! }, VALIDADE.codigo)
    local.searchParams.set('codigo', codigo)
    return c.redirect(local.href)
  })

  app.post('/sessao', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const codigo = selo.ler('codigo', String(corpo?.codigo ?? ''))
    const desafio = createHash('sha256').update(String(corpo?.verificador ?? '')).digest('base64url')
    if (!codigo || codigo.desafio !== desafio) throw falha(400, 'O login venceu. Tente de novo.')
    return c.json({ token: selo.criar('sessao', { steamId: codigo.steamId! }, VALIDADE.sessao) })
  })

  app.use('/eu/*', async (c, next) => {
    const token = /^Bearer (\S+)$/.exec(c.req.header('Authorization') ?? '')?.[1]
    const sessao = token && selo.ler('sessao', token)
    if (!sessao) throw falha(401, 'Entre de novo com a Steam.')
    c.set('steamId', sessao.steamId!)
    await next()
  })

  app.get('/eu/perfil', async (c) => {
    const id = c.get('steamId')
    return c.json(await perfil(id))
  })

  app.route('/eu', rotasDeAmigos(banco, perfil))

  /** `jogos` é `null` quando os detalhes de jogos da conta são privados. */
  app.get('/eu/jogos', async (c) => {
    const id = c.get('steamId')
    return c.json({ jogos: await jogos.obter(id, () => steam.jogos(id)) })
  })

  /** Conquistas de cada jogo, `null` em quem não tem. Os jogos que a Steam não respondeu ficam de fora. */
  app.get('/eu/conquistas', async (c) => {
    const id = c.get('steamId')
    const lista = c.req.query('jogos') ?? ''
    if (!LISTA_DE_JOGOS.test(lista)) throw falha(400, 'Lista de jogos inválida.')
    const pares = await Promise.all(
      [...new Set(lista.split(','))].map(async (appId) => {
        try {
          return [appId, await conquistas.obter(`${id}:${appId}`, () => steam.conquistas(id, appId))] as const
        } catch (erro) {
          if (!(erro instanceof ErroSteam)) throw erro
          console.error('Steam:', erro.message)
          return null
        }
      })
    )
    return c.json({ conquistas: Object.fromEntries(pares.filter((par) => par !== null)) })
  })

  /** Cada conquista de um jogo. */
  app.get('/eu/conquistas/:jogo', async (c) => {
    const id = c.get('steamId')
    const appId = c.req.param('jogo')
    if (!/^\d{1,10}$/.test(appId)) throw falha(400, 'Jogo inválido.')
    const lista = await detalhes.obter(`${id}:${appId}`, async () =>
      steam.listarConquistas(id, appId, await icones.obter(appId, () => steam.icones(appId)))
    )
    return c.json({ conquistas: lista })
  })

  return app
}
