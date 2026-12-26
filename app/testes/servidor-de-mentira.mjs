import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { criarAdministracao } from './administracao-de-mentira.mjs'
import { buscarNoKlipy, criarAnexos } from './anexos-de-mentira.mjs'
import { criarPartidas } from './partidas-de-mentira.mjs'
import { criarPaginas, responderDaLoja } from './paginas-de-mentira.mjs'
import { criarPerfis } from './perfis-de-mentira.mjs'
import { criarProtecao } from './protecao-de-mentira.mjs'
import { criarServidores, reagir } from './servidores-de-mentira.mjs'
import { PAGINA_HUMANA } from './verificacao-de-mentira.mjs'
import { escutar } from './porta-livre.mjs'

const STEAM_ID = '76561197972611406'
const JOGOS = [
  { appId: '100', nome: 'Farol', minutosJogados: 180, ultimaVez: '2026-02-01T00:00:00.000Z' },
  { appId: '600', nome: 'Maré', minutosJogados: 0, ultimaVez: null },
  // Com o Farol, passam dos 5 jogos que o perfil mostra de início.
  ...['Neblina', 'Orvalho', 'Pedra', 'Quilha', 'Rochedo'].map((nome, i) => ({
    appId: String(700 + i),
    nome,
    minutosJogados: 50 - i,
    ultimaVez: null
  }))
]

/** Pedra não tem conquistas, e a Steam não respondeu sobre Quilha. */
const CONQUISTAS = {
  100: { feitas: 12, total: 40 },
  700: { feitas: 1230, total: 1230 },
  701: { feitas: 0, total: 8 },
  702: null,
  704: { feitas: 3, total: 9 }
}

/** O Farol tem uma conquista feita, uma que falta e uma secreta. */
const LISTA = [
  { nome: null, descricao: null, icone: null, feita: false, feitaEm: null },
  { nome: 'Luz acesa', descricao: 'Acenda o farol.', icone: null, feita: false, feitaEm: null },
  {
    nome: 'Primeira noite',
    descricao: 'Passe uma noite no farol.',
    icone: 'https://127.0.0.1:1/icone.jpg',
    feita: true,
    feitaEm: '2026-02-01T12:00:00.000Z'
  }
]

const pessoa = (id, nome) => ({ id, nome, avatar: null })

/** Bia joga, Caio está ausente, Davi está offline e Eva quer ser amiga. */
const criarAmigos = () => ({
  codigo: 'ABCD2345',
  amigos: [
    { ...pessoa('bia', 'Bia'), verificacao: 'criador', descricao: 'Só jogo de história.\nChame depois das 21h.', estado: 'online', jogo: { nome: 'Farol', appId: null }, musica: { nome: 'Maré alta', artista: 'Os Faróis', faixa: null } },
    { ...pessoa('caio', 'Caio'), estado: 'ausente', jogo: null },
    { ...pessoa('davi', 'Davi'), estado: 'offline', jogo: null }
  ],
  recebidos: [pessoa('eva', 'Eva')],
  enviados: []
})

/** Como no Supabase, o servidor fica dentro de um caminho. */
const PREFIXO = '/functions/v1/kymera'

/**
 * Imita o servidor do Kymera, com logins aceitos na hora. A Steam é da Ana, os outros criam uma conta
 * sem nome, e o login da Epic já é de outra conta. O código do e-mail é 123456.
 */
export async function criarServidor() {
  /** Com `steamFora`, a lista de jogos falha como no servidor de verdade. */
  const servidorFalso = { steamFora: false, retro: null }
  let desafio = ''
  let provedor = 'steam'
  /** Verificações já usadas, porque cada uma vale uma vez. */
  const humanos = new Set()
  const conta = { id: '', nome: 'Jogador', logins: [], semNome: true, avatar: null, fotoEscolhida: false, descricao: '', fundo: null }
  const temSteam = () => conta.logins.some((l) => l.provedor === 'steam')
  const entrarCom = (nome) => {
    conta.logins.push({ provedor: nome, rotulo: nome === 'email' ? 'ana@exemplo.com' : 'Ana' })
    if (nome === 'steam') Object.assign(conta, { nome: 'Ana', semNome: false, administra: true, assinatura: { plano: 'pro', ate: null }, verificacao: 'staff' })
  }
  const administracao = criarAdministracao()
  const paginas = criarPaginas()
  /** Jogos pedidos em cada consulta de conquistas. */
  const consultas = []
  const lista = criarAmigos()
  /** Conversa com a Bia, que mandou a última mensagem. */
  let mensagens = [
    { id: 1, minha: true, texto: 'Você viu o final do farol?', em: '2026-02-01T12:00:00.000Z', reacoes: [] },
    { id: 2, minha: false, texto: 'Vi! Valeu cada hora.', em: '2026-02-01T12:01:00.000Z', reacoes: [] }
  ]
  let lida = 1
  const anexos = criarAnexos()
  const protecao = criarProtecao()
  const perfis = criarPerfis('bia')
  const servidores = criarServidores('ana', anexos, protecao.bloqueou)
  const receber = (minha, texto) => mensagens.push({ id: mensagens.at(-1).id + 1, minha, texto, em: new Date().toISOString() })
  const partidas = criarPartidas('ana', async (texto, { canal, convidados }) => {
    if (convidados.includes('bia')) receber(true, texto)
    if (canal !== null) await servidores('POST', `/canais/${canal}/mensagens`, { texto })
  })
  /** O que o aplicativo contou sobre a pessoa, em ordem. */
  const presencas = []
  /** Mudanças do perfil que chegaram. */
  const edicoes = []
  /** Começos de caminho que só respondem depois de soltos. */
  const presos = new Map()
  const servidor = createServer(async (pedido, resposta) => {
    const url = new URL(pedido.url, 'http://127.0.0.1')
    const json = (dados, status = 200) =>
      resposta.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(dados))

    if (url.pathname.startsWith('/steam/')) return json(responderDaLoja(url, (id) => JOGOS.find((j) => j.appId === id)?.nome))
    if (url.pathname === `${PREFIXO}/entrar`) {
      desafio = url.searchParams.get('desafio')
      provedor = url.searchParams.get('provedor')
      const volta = `http://127.0.0.1:${url.searchParams.get('porta')}/?codigo=codigo-certo`
      return resposta.writeHead(302, { Location: volta }).end()
    }
    if (url.pathname === `${PREFIXO}/drive/ligar`) {
      desafio = url.searchParams.get('desafio')
      const volta = `http://127.0.0.1:${url.searchParams.get('porta')}/?codigo=codigo-drive`
      return resposta.writeHead(302, { Location: volta }).end()
    }
    let corpo = ''
    for await (const parte of pedido) corpo += parte
    for (const [caminho, solto] of presos) if (url.pathname.startsWith(PREFIXO + caminho)) await solto
    if (url.pathname === `${PREFIXO}/entrar/opcoes`) {
      return json({ provedores: ['steam', 'google', 'epic', 'email', 'futuro'], drive: true, humano: PAGINA_HUMANA })
    }
    if (url.pathname === `${PREFIXO}/email`) {
      const { humano } = JSON.parse(corpo)
      if (!humano?.startsWith('email-') || humanos.has(humano)) return json({ erro: 'Não deu para confirmar que você é uma pessoa.' }, 403)
      humanos.add(humano)
      return json({ ok: true })
    }
    if (url.pathname === `${PREFIXO}/email/conferir`) {
      const { numero, ...resto } = JSON.parse(corpo)
      if (numero !== '123456') return json({ erro: 'Código errado ou vencido.' }, 400)
      desafio = resto.desafio
      provedor = 'email'
      return json({ codigo: 'codigo-certo' })
    }
    const ligando = url.pathname === `${PREFIXO}/eu/logins`
    if (url.pathname === `${PREFIXO}/sessao` || ligando) {
      const { codigo, verificador, juntar } = JSON.parse(corpo)
      const certo = createHash('sha256').update(verificador).digest('base64url') === desafio
      if (codigo !== 'codigo-certo' || !certo) return json({ erro: 'O login venceu.' }, 400)
      if (ligando && provedor === 'epic' && !juntar) {
        return json({ erro: 'Esse login já é de outra conta do Kymera.', juntar: true }, 409)
      }
      if (!ligando) Object.assign(conta, { id: `conta-${provedor}`, nome: 'Jogador', logins: [], semNome: true })
      entrarCom(provedor)
      return json({ token: 'sessao-certa' })
    }
    if (url.pathname.startsWith('/klipy/')) {
      const achados = buscarNoKlipy(`http://klipy${pedido.url.slice('/klipy'.length)}`)
      return json(achados ?? { result: false }, achados ? 200 : 404)
    }
    if (pedido.headers.authorization !== 'Bearer sessao-certa') {
      return json({ erro: 'Entre de novo na sua conta.' }, 401)
    }
    if (url.pathname.startsWith(`${PREFIXO}/eu/logins/`)) {
      conta.logins = conta.logins.filter((l) => !url.pathname.endsWith(`/${l.provedor}`))
      return json({ token: 'sessao-certa' })
    }
    if (url.pathname === `${PREFIXO}/eu/nome`) {
      Object.assign(conta, { nome: JSON.parse(corpo).nome, semNome: false })
      return json({ ok: true })
    }
    if (url.pathname === `${PREFIXO}/eu/retro`) {
      if (pedido.method === 'GET') return json({ ligacao: servidorFalso.retro })
      servidorFalso.retro = pedido.method === 'PUT' ? JSON.parse(corpo) : null
      return json({ ok: true })
    }
    if (url.pathname === `${PREFIXO}/eu/drive`) {
      const { codigo, verificador } = JSON.parse(corpo)
      const certo = createHash('sha256').update(verificador).digest('base64url') === desafio
      if (codigo !== 'codigo-drive' || !certo) return json({ erro: 'O pedido venceu.' }, 400)
      return json({ acesso: 'acesso-certo', segundos: 3600, renovacao: 'renovacao-certa' })
    }
    if (url.pathname === `${PREFIXO}/eu/drive/renovar`) {
      if (JSON.parse(corpo).renovacao !== 'renovacao-certa') return json({ erro: 'Ligue o Google Drive de novo.' }, 409)
      return json({ acesso: 'acesso-certo', segundos: 3600 })
    }
    if (url.pathname === `${PREFIXO}/eu/perfil` && pedido.method === 'PUT') {
      const { foto, ...resto } = JSON.parse(corpo)
      edicoes.push({ ...resto, ...(foto && { foto }) })
      if (resto.nome === 'falhe') return json({ erro: 'Não deu.' }, 400)
      Object.assign(conta, resto, resto.nome && { semNome: false })
      if (foto !== undefined) {
        Object.assign(conta, { avatar: foto && `https://foto.exemplo/foto/${edicoes.length}`, fotoEscolhida: foto !== null })
      }
      return json({ ok: true })
    }
    // Sem canal, o aplicativo busca as conversas depois de cada mudança.
    if (url.pathname === `${PREFIXO}/eu/canal`) return json({ canal: null, imagens: true, gifs: 'chave-do-klipy' })
    if (url.pathname === `${PREFIXO}/eu/imagens`) {
      const guardada = anexos.guardar(JSON.parse(corpo))
      return json(guardada, guardada.erro ? 502 : 200)
    }
    if (url.pathname === `${PREFIXO}/eu/conversas`) {
      const novas = mensagens.filter((m) => !m.minha && m.id > lida).length
      const { imagens, gif, ...ultima } = mensagens.at(-1)
      const anexo = gif ? 'gif' : 'imagem'
      return json({ conversas: [{ amigo: 'bia', nome: 'Bia', novas, ultima: { ...ultima, ...((imagens || gif) && { anexo }) } }] })
    }
    if (url.pathname === `${PREFIXO}/eu/conversas/bia/lida`) {
      lida = JSON.parse(corpo).ate
      return json({ ok: true })
    }
    if (url.pathname === `${PREFIXO}/eu/conversas/bia`) {
      if (pedido.method === 'GET') return json({ mensagens })
      const { texto, ...resto } = JSON.parse(corpo)
      if (texto === 'falhe') return json({ erro: 'Não deu.' }, 400)
      mensagens.push({ id: mensagens.at(-1).id + 1, minha: true, texto, em: new Date().toISOString(), reacoes: [], ...anexos.ler(resto) })
      return json({ id: mensagens.at(-1).id })
    }
    if (url.pathname.startsWith(`${PREFIXO}/eu/conversas/`)) return json({ mensagens: [] })
    if (url.pathname.startsWith(`${PREFIXO}/eu/mensagens/`)) {
      if (pedido.method === 'PUT') {
        reagir(mensagens.find((m) => url.pathname.endsWith(`/${m.id}/reacao`)), JSON.parse(corpo))
        return json({ ok: true })
      }
      mensagens = mensagens.filter((m) => !url.pathname.endsWith(`/${m.id}`))
      return json({ ok: true })
    }
    const daPagina = paginas(pedido.method, url.pathname.slice(`${PREFIXO}/eu`.length), url.searchParams, corpo && JSON.parse(corpo))
    if (daPagina) return json(daPagina)
    const daAdministracao = administracao(
      pedido.method, url.pathname.slice(`${PREFIXO}/eu`.length), url.searchParams.get('busca'), corpo && JSON.parse(corpo),
      url.searchParams.has('selo'), url.searchParams.has('decididas')
    )
    if (daAdministracao) return json(daAdministracao)
    const daProtecao = protecao(pedido.method, url.pathname.slice(`${PREFIXO}/eu`.length), corpo && JSON.parse(corpo))
    if (daProtecao) return json(daProtecao)
    const dosPerfis = perfis(pedido.method, url.pathname.slice(`${PREFIXO}/eu`.length), corpo && JSON.parse(corpo))
    if (dosPerfis) return json(dosPerfis, dosPerfis.erro ? 500 : 200)
    const dasPartidas = await partidas(pedido.method, url.pathname.slice(`${PREFIXO}/eu`.length), corpo && JSON.parse(corpo))
    if (dasPartidas) return json(dasPartidas, dasPartidas.erro ? 404 : 200)
    const dosServidores = await servidores(pedido.method, url.pathname.slice(`${PREFIXO}/eu`.length), corpo && JSON.parse(corpo), url.searchParams.get('texto'))
    if (dosServidores) return json(dosServidores, dosServidores.erro ? 400 : 200)
    if (url.pathname === `${PREFIXO}/eu/presenca`) {
      presencas.push(JSON.parse(corpo))
      return json(lista)
    }
    if (url.pathname === `${PREFIXO}/eu/amigos`) {
      if (JSON.parse(corpo).codigo !== 'WXYZ-6789') return json({ erro: 'Ninguém tem esse código.' }, 400)
      lista.enviados.push(pessoa('fabi', 'Fabi'))
      return json({ resultado: 'enviado' })
    }
    if (url.pathname.startsWith(`${PREFIXO}/eu/amigos/`)) {
      const id = url.pathname.split('/').pop()
      const pedida = lista.recebidos.find((p) => p.id === id)
      for (const nome of ['amigos', 'recebidos', 'enviados']) lista[nome] = lista[nome].filter((p) => p.id !== id)
      if (pedido.method === 'PUT') lista.amigos.push({ ...pedida, estado: 'online', jogo: null })
      return json({ ok: true })
    }
    if (url.pathname === `${PREFIXO}/eu/codigo`) {
      lista.codigo = 'EFGH2345'
      return json({ ok: true })
    }
    if (url.pathname === `${PREFIXO}/eu` && pedido.method === 'DELETE') {
      Object.assign(lista, { amigos: [], recebidos: [], enviados: [] })
      return json({ ok: true })
    }
    if (url.pathname === `${PREFIXO}/eu/conquistas`) {
      const pedidos = url.searchParams.get('jogos').split(',')
      consultas.push(pedidos)
      const conquistas = pedidos.filter((id) => id in CONQUISTAS).map((id) => [id, CONQUISTAS[id]])
      return json({ conquistas: Object.fromEntries(conquistas) })
    }
    if (url.pathname === `${PREFIXO}/eu/conquistas/100`) return json({ conquistas: LISTA })
    if (url.pathname === `${PREFIXO}/eu/perfil`) {
      return json({ ...conta, steamId: temSteam() ? STEAM_ID : null })
    }
    if (servidorFalso.steamFora) return json({ erro: 'A Steam não respondeu. Tente de novo em alguns minutos.' }, 502)
    json({ jogos: temSteam() ? JOGOS : [] })
  })
  await escutar(servidor)
  return Object.assign(servidorFalso, {
    endereco: `http://127.0.0.1:${servidor.address().port}${PREFIXO}`,
    consultas,
    presencas,
    /** Alguém pede amizade, e o aplicativo descobre na próxima lista. */
    pedirAmizade: (nome) => void lista.recebidos.push(pessoa(nome.toLowerCase(), nome)),
    edicoes,
    anexos,
    denuncias: protecao.recebidas,
    perfis,
    ligarVoz: servidores.ligarVoz,
    mudarTela: servidores.mudarTela,
    partilha: partidas.partilha,
    /** A Bia manda uma mensagem. */
    receber: (texto) => receber(false, texto),
    /** Deixa um caminho sem resposta até a função devolvida ser chamada. */
    segurar(caminho) {
      let soltar
      presos.set(caminho, new Promise((pronto) => (soltar = pronto)))
      return () => {
        presos.delete(caminho)
        soltar()
      }
    },
    fechar() {
      servidor.close()
      servidor.closeAllConnections()
    }
  })
}
