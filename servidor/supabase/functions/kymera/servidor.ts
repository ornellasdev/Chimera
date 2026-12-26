import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import { rotasDeAdministracao } from './administracao.ts'
import { rotasDeAmigos } from './amigos.ts'
import type { Banco } from './banco.ts'
import { avisoDeSuspensao, Contas, type NomeDoProvedor, type Variaveis } from './contas.ts'
import { rotasDeConversas, type Campainha } from './conversas.ts'
import type { Despertador } from './despertador.ts'
import { criarDrive, type GoogleDrive } from './drive.ts'
import type { Carteiro } from './email.ts'
import { idiomaDe } from './idioma.ts'
import type { Porteiro } from './humano.ts'
import { criarAlbum, type Deposito } from './imagens.ts'
import { rotasDeJogos } from './jogos.ts'
import { Memoria } from './memoria.ts'
import type { Precos } from './precos.ts'
import type { Provedor } from './provedores.ts'
import type { Rele } from './rele.ts'
import { rotasDoResumo } from './resumo.ts'
import { rotasDoRetro } from './retro.ts'
import { Selo } from './selo.ts'
import { rotasDeProtecao } from './protecao.ts'
import { rotasDePartidas } from './partidas.ts'
import { rotasDeServidores } from './servidores.ts'
import { criarVoz } from './voz.ts'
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

const VALIDADE_ESTADO = 15 * MINUTO

/** De 1 a 20 jogos separados por vírgula, porque cada um é uma consulta à Steam. */
const LISTA_DE_JOGOS = /^\d{1,10}(,\d{1,10}){0,19}$/

export interface Configuracao {
  chaveSteam: string
  segredo: string
  /** Endereço em que a internet vê este servidor, sem barra no fim. */
  enderecoPublico: string
  banco: Banco
  /** Só entram os que têm as chaves configuradas. */
  provedores?: Partial<Record<NomeDoProvedor, Provedor>>
  carteiro?: Carteiro | null
  /** Sem ele, ninguém precisa provar que é uma pessoa para entrar. */
  porteiro?: Porteiro | null
  /** Sem ele, os saves não vão para a nuvem. */
  drive?: GoogleDrive | null
  /** Sem ela, as mensagens novas só aparecem quando o aplicativo busca. */
  campainha?: Campainha | null
  /** Sem ele, o celular só sabe das mensagens com o aplicativo aberto. */
  despertador?: Despertador | null
  /** Sem ele, as chamadas só vão direto de um aparelho ao outro. */
  rele?: Rele | null
  /** Sem ele, os aplicativos só mostram os preços da Steam. */
  precos?: Precos | null
  /** Sem ele, não dá para enviar imagens. */
  deposito?: Deposito | null
  /** Chave do KLIPY. Sem ela, não dá para procurar GIFs. */
  gifs?: string | null
  buscar?: typeof fetch
}

const falha = (status: 400 | 401 | 403 | 502, erro: string) =>
  new HTTPException(status, { res: Response.json({ erro }, { status }) })

/** O 127.0.0.1 não serve no Android, que congela o aplicativo enquanto a pessoa está no navegador. */
const RETORNO_ANDROID = 'br.com.ornsoft.kymera:/entrar'

/** Endereço em que o aplicativo que começou o login recebe a resposta. */
function enderecoDoAplicativo(estado: Record<string, string>, resposta: { codigo: string } | { erro: string }): string {
  const base = estado.app === 'android' ? RETORNO_ANDROID : `http://127.0.0.1:${estado.porta}/`
  return `${base}?${new URLSearchParams(resposta)}`
}

export function criarServidor({
  chaveSteam,
  segredo,
  enderecoPublico,
  banco,
  provedores = {},
  carteiro = null,
  porteiro = null,
  drive = null,
  campainha = null,
  despertador = null,
  rele = null,
  precos = null,
  deposito = null,
  gifs = null,
  buscar = fetch
}: Configuracao) {
  const selo = new Selo(segredo)
  const steam = new ApiSteam(chaveSteam, buscar)
  const perfis = new Memoria<PerfilSteam>(5 * MINUTO * 1000)
  const jogos = new Memoria<JogoDaConta[] | null>(5 * MINUTO * 1000)
  const conquistas = new Memoria<Conquistas | null>(5 * MINUTO * 1000, 5000)
  const detalhes = new Memoria<Conquista[]>(5 * MINUTO * 1000)
  const icones = new Memoria<Map<string, Icones>>(DIA * 1000)
  const perfil = (id: string) => perfis.obter(id, () => steam.perfil(id))
  const contas = new Contas({ banco, selo, segredo, enderecoPublico, perfil, carteiro, porteiro })
  const volta = new URL(`${enderecoPublico}/entrar/volta`)
  /** Página do site que confere se há uma pessoa. */
  const verificar = new URL('/verificar', enderecoPublico)

  const app = new Hono<{ Variables: Variaveis }>().basePath(PREFIXO)
  // Antes dos cabeçalhos de todas as rotas, para valer por último: a foto é para o aplicativo do celular
  // mostrar e guardar.
  app.use('/foto/*', async (c, next) => {
    await next()
    if (!c.res.ok) return
    c.header('Cache-Control', 'public, max-age=86400')
    c.header('Cross-Origin-Resource-Policy', 'cross-origin')
  })
  app.use(secureHeaders({ referrerPolicy: 'no-referrer' }))
  // Uma mensagem de 2.000 letras com emojis, aspas e um GIF passa de 8 KB.
  const limite = bodyLimit({ maxSize: 32 * 1024 })
  // A descrição de uma conexão com voz e tela pode passar de 8 KB.
  const limiteDaVoz = bodyLimit({ maxSize: 64 * 1024 })
  const limiteDoPerfil = bodyLimit({ maxSize: 128 * 1024 })
  // Nome e número de até 3.000 jogos.
  const limiteDosJogos = bodyLimit({ maxSize: 768 * 1024 })
  // Uma imagem de 3 MB e a cópia menor, em base64.
  const limiteDasImagens = bodyLimit({ maxSize: 4.5 * 1024 * 1024 })
  const limites: Record<string, typeof limite> = {
    [`${PREFIXO}/eu/imagens`]: limiteDasImagens,
    [`${PREFIXO}/eu/voz/sinal`]: limiteDaVoz,
    [`${PREFIXO}/eu/perfil`]: limiteDoPerfil,
    [`${PREFIXO}/eu/partilha`]: limiteDosJogos,
    [`${PREFIXO}/eu/partilha/jogos`]: limiteDosJogos
  }
  app.use((c, next) => (limites[c.req.path] ?? limite)(c, next))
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

  /** Diz também quais chaves já foram configuradas, sem mostrá-las. */
  app.get('/saude', (c) =>
    c.json(
      {
        ok: chaveSteam !== '',
        humano: porteiro !== null,
        firebase: despertador !== null,
        voz: campainha !== null,
        rele: rele !== null,
        precos: precos !== null,
        imagens: deposito !== null,
        gifs: gifs !== null
      },
      chaveSteam ? 200 : 503
    )
  )

  /*
   * Login. O aplicativo abre /entrar no navegador e espera em 127.0.0.1:porta. O código que volta
   * só vira sessão com o verificador, que nunca sai do aplicativo (o mesmo princípio do PKCE).
   * O Android manda `app=android` no lugar da porta e recebe o código por um endereço só dele.
   */
  /** Para onde a resposta volta, e o hash do verificador. `null` se o pedido não veio do aplicativo. */
  const lerPedido = (c: Context): { app: string; desafio: string } | { porta: string; desafio: string } | null => {
    const porta = c.req.query('porta') ?? ''
    const desafio = c.req.query('desafio') ?? ''
    if (!/^[\w-]{43}$/.test(desafio)) return null
    if (c.req.query('app') === 'android') return { app: 'android', desafio }
    const portaValida = /^\d{4,5}$/.test(porta) && Number(porta) >= 1024 && Number(porta) <= 65535
    return portaValida ? { porta, desafio } : null
  }

  app.get('/entrar', async (c) => {
    const pedido = lerPedido(c)
    // As versões até a 0.15.0 não dizem o provedor.
    const nome = (c.req.query('provedor') ?? 'steam') as NomeDoProvedor
    const provedor = Object.hasOwn(provedores, nome) ? provedores[nome] : undefined
    if (!pedido || (nome !== 'steam' && !provedor)) return c.text('Abra o login pelo aplicativo Kymera.', 400)
    if (porteiro) {
      const humano = c.req.query('humano')
      // A página volta para cá com o mesmo pedido e o token.
      if (!humano) {
        const volta = new URLSearchParams({ ...pedido, provedor: nome })
        if (c.req.query('idioma') === 'en') volta.set('idioma', 'en')
        return c.redirect(`${verificar.href}?${volta}`)
      }
      if (!(await porteiro(humano, 'entrar'))) {
        return c.text('Não deu para confirmar que você é uma pessoa. Volte ao Kymera e tente de novo.', 403)
      }
    }
    const estado = selo.criar('estado', { ...pedido, provedor: nome }, VALIDADE_ESTADO)
    if (provedor) return c.redirect(provedor.endereco(volta.href, estado))
    const destino = new URL(volta)
    destino.searchParams.set('estado', estado)
    return c.redirect(enderecoDeLogin(destino.href))
  })

  /** Formas de entrar que este servidor aceita agora, e o mais que o aplicativo precisa saber antes. */
  app.get('/entrar/opcoes', (c) =>
    c.json({
      provedores: ['steam', ...Object.keys(provedores), ...(carteiro ? ['email'] : [])],
      drive: drive !== null,
      // O aplicativo mostra esta página antes de pedir o código por e-mail.
      humano: porteiro ? `${verificar.href}?em=app` : null
    })
  )

  /** Pede ao Google acesso aos saves. Não é um login: só serve a quem já entrou na conta do Kymera. */
  app.get('/drive/ligar', (c) => {
    const pedido = lerPedido(c)
    if (!drive || !pedido) return c.text('Ligue o Google Drive pelo aplicativo Kymera.', 400)
    return c.redirect(drive.endereco(volta.href, selo.criar('estado', { ...pedido, para: 'drive' }, VALIDADE_ESTADO)))
  })

  app.get('/entrar/volta', async (c) => {
    const parametros = new URL(c.req.url).searchParams
    // A Steam devolve o endereço inteiro, e os outros usam o `state` do OAuth.
    const texto = parametros.get('estado') ?? parametros.get('state') ?? ''
    const estado = selo.ler('estado', texto)
    if (!estado) return c.text('Este login venceu. Volte ao Kymera e tente de novo.', 400)

    const nome = estado.provedor as NomeDoProvedor
    const provedor = provedores[nome]
    if (parametros.get('openid.mode') === 'cancel' || parametros.get('error') === 'access_denied') {
      return c.redirect(enderecoDoAplicativo(estado, { erro: 'cancelado' }))
    }
    if (estado.para === 'drive') {
      // O código do Google só vale com o segredo do Kymera, e o aplicativo o troca já com a sessão.
      const dados = { codigo: parametros.get('code') ?? '', desafio: estado.desafio! }
      return c.redirect(enderecoDoAplicativo(estado, { codigo: selo.criar('drive', dados, VALIDADE_ESTADO) }))
    }

    let identidade
    if (provedor) {
      identidade = await provedor.identificar(parametros.get('code') ?? '', volta.href).catch((erro) => {
        console.error(`${provedor.nome}:`, erro)
        return null
      })
    } else if (nome === 'steam') {
      const esperada = new URL(volta)
      esperada.searchParams.set('estado', texto)
      const sujeito = await conferirLogin(parametros, esperada.href, buscar)
      identidade = sujeito && { sujeito, rotulo: null, nome: null }
    }
    if (!identidade) {
      return c.text(`${provedor?.nome ?? 'Steam'}: o login não foi confirmado. Volte ao Kymera e tente de novo.`, 400)
    }
    const codigo = contas.criarCodigo(nome, identidade, estado.desafio!)
    return c.redirect(enderecoDoAplicativo(estado, { codigo }))
  })

  app.route('/email', contas.rotasDeEmail())
  app.route('/foto', contas.rotaDeFotos())

  app.post('/sessao', async (c) => {
    const login = contas.lerCodigo(await c.req.json().catch(() => null))
    if (!login) throw falha(400, 'O login venceu. Tente de novo.')
    const pessoa = await contas.entrar(login.provedor, login.identidade)
    const conta = await contas.abrir({ pessoa })
    if (conta?.suspensa) throw falha(403, avisoDeSuspensao(conta))
    return c.json({ token: contas.criarSessao(pessoa) })
  })

  app.use('/eu/*', async (c, next) => {
    const token = /^Bearer (\S+)$/.exec(c.req.header('Authorization') ?? '')?.[1]
    const sessao = token && selo.ler('sessao', token)
    if (!sessao) throw falha(401, 'Entre de novo na sua conta.')
    const conta = async () => {
      const aberta = await contas.abrir(sessao)
      if (!aberta) throw falha(401, 'Entre de novo na sua conta.')
      // Com 401, o aplicativo sai da conta.
      if (aberta.suspensa) throw falha(401, avisoDeSuspensao(aberta))
      return aberta
    }
    c.set('conta', conta)
    // Mesmo nas sessões antigas, que já dizem o SteamID, a conta é conferida: ela pode estar suspensa ou ter
    // desligado a Steam.
    c.set('steamId', async () => (await conta()).steamId)
    await next()
  })

  const exigirSteam = async (steamId: () => Promise<string | null>): Promise<string> => {
    const id = await steamId()
    if (!id) throw falha(400, 'Ligue a Steam à sua conta para ver as conquistas.')
    return id
  }

  const voz = criarVoz(banco, segredo, campainha, despertador, rele)
  // Quem sai de um servidor, deixa de ser amigo ou apaga a conta sai também da chamada.
  app.on('DELETE', ['/eu', '/eu/servidores/*', '/eu/amigos/*'], async (_, next) => {
    await next()
    await voz.faxina()
  })
  const album = criarAlbum(banco, deposito)
  // Apagar uma mensagem, um canal, um servidor, uma amizade ou a conta apaga também os arquivos.
  app.on('DELETE', '/eu/*', async (_, next) => {
    await next()
    await album.faxina()
  })
  app.route('/eu', contas.rotas())
  app.route('/eu', rotasDeAmigos({ banco, perfil, segredo, campainha, despertador }))
  app.route('/eu', rotasDeConversas({ banco, segredo, campainha, despertador, album, gifs }))
  app.route('/eu', album.rotas)
  app.route('/eu', rotasDeServidores({ banco, segredo, campainha, voz, album }))
  app.route('/eu', voz.rotas)
  app.route('/eu', rotasDePartidas(banco, segredo, campainha, despertador))
  app.route('/eu', rotasDeAdministracao(banco, segredo, campainha, voz.faxina, album))
  app.route('/eu', rotasDeProtecao(banco, segredo, campainha, voz.faxina, album))
  app.route('/eu', rotasDeJogos(banco, steam, precos))
  app.route('/eu', rotasDoRetro(banco, segredo))
  app.route('/eu', rotasDoResumo(banco))
  if (drive) app.route('/eu', criarDrive({ google: drive, selo, segredo, volta: volta.href }))

  /** `jogos` é `null` quando os detalhes de jogos da conta são privados, e vazio para quem não ligou a Steam. */
  app.get('/eu/jogos', async (c) => {
    const id = await c.get('steamId')()
    return c.json({ jogos: id ? await jogos.obter(id, () => steam.jogos(id)) : [] })
  })

  /** Conquistas de cada jogo, `null` em quem não tem. Os jogos que a Steam não respondeu ficam de fora. */
  app.get('/eu/conquistas', async (c) => {
    const id = await exigirSteam(c.get('steamId'))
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
    const id = await exigirSteam(c.get('steamId'))
    const appId = c.req.param('jogo')
    if (!/^\d{1,10}$/.test(appId)) throw falha(400, 'Jogo inválido.')
    const idioma = idiomaDe(c)
    const lista = await detalhes.obter(`${id}:${appId}:${idioma}`, async () =>
      steam.listarConquistas(id, appId, await icones.obter(appId, () => steam.icones(appId)), idioma)
    )
    return c.json({ conquistas: lista })
  })

  return app
}
