// Abre a interface pronta (`saida/`) em tamanhos de Galaxy, com um servidor de mentira, e confere o
// que uma pessoa faria. As imagens ficam em `capturas/`. Uso: node testes/abrir-telas.mjs [aparelho…]
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { criarAdministracao } from '../../app/testes/administracao-de-mentira.mjs'
import { buscarNoKlipy, criarAnexos, desenharGif, fazerPng, GIF_PEQUENO } from '../../app/testes/anexos-de-mentira.mjs'
import { acharPortugues, lerTela } from '../../app/testes/em-portugues.mjs'
import { criarDrive } from '../../app/testes/drive-de-mentira.mjs'
import { criarEstudio } from '../../app/testes/estudio-de-mentira.mjs'
import { criarPartidas } from '../../app/testes/partidas-de-mentira.mjs'
import { criarPaginas, desenharImagem, responderDaLoja } from '../../app/testes/paginas-de-mentira.mjs'
import { CHAVE, criarRetro } from '../../app/testes/retro-de-mentira.mjs'
import { criarPerfis } from '../../app/testes/perfis-de-mentira.mjs'
import { criarProtecao } from '../../app/testes/protecao-de-mentira.mjs'
import { criarServidores, reagir } from '../../app/testes/servidores-de-mentira.mjs'
import { mostrarVerificacao, PAGINA_HUMANA } from '../../app/testes/verificacao-de-mentira.mjs'

/** Tamanhos em pixels de CSS. O último valor é a altura do furo da câmera. */
const APARELHOS = {
  'galaxy-s': [360, 780, 32],
  'galaxy-a-letra-grande': [360, 800, 28, 1.3],
  'flip-tela-de-fora': [380, 420, 0],
  'fold-aberto': [768, 884, 32],
  deitado: [780, 360, 0],
  dex: [1280, 720, 0]
}
const NOMES = ['Farol', 'Maré', 'Neblina', 'Orvalho', 'Pedra', 'Quilha', 'Rochedo', 'Areia', 'Âncora do Fim do Mundo']
const JOGOS = Array.from({ length: 540 }, (_, i) => ({
  appId: String(100 + i),
  nome: NOMES[i] ?? `Jogo ${i + 1}`,
  minutosJogados: i < 60 ? 9000 - i * 140 : 0,
  ultimaVez: i < 60 ? new Date(Date.UTC(2026, 10, 30) - i * 86_400_000).toISOString() : null
}))
const LISTA = Array.from({ length: 12 }, (_, i) => ({
  nome: i === 11 ? null : `Conquista ${i + 1}`,
  descricao: i === 11 ? null : 'Passe uma noite inteira no farol sem apagar a luz.',
  icone: null,
  feita: i < 7,
  feitaEm: i < 7 ? '2026-11-20T12:00:00.000Z' : null
}))
const capa = (id, w, h) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl(${(id * 47) % 360} 60% 55%)"/><stop offset="1" stop-color="hsl(${(id * 47 + 70) % 360} 60% 22%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${w * 0.6}" cy="${h * 0.38}" r="${h * 0.2}" fill="#fff" opacity=".25"/></svg>`

/** Última versão no GitHub de mentira. */
let publicada = 'v0.0.1'

/** Conversa com a Bia no servidor de mentira. Ela enviou as duas últimas. */
let mensagens = []
const MENSAGENS = ['Você viu o final do farol?', 'Vi! Chorei um pouco, mas valeu cada hora.', 'Hoje tem mais?', 'Entro às 21h. Leva o mapa que a gente achou na ilha, senão vamos dar volta de novo.']

/** O que a pessoa mudou no próprio perfil. */
/** Gil pediu amizade. */
let pediram = false
let perfil = {}

let servidores
let administracao
let protecao
let partidas
let perfis
let paginas
let anexos
/** Enquanto não termina, as contagens de conquistas ficam sem resposta. */
let contagens

/** A conta do RetroAchievements que o servidor guarda. */
let ligacaoDoRetro = null

async function responder(url, metodo, corpo) {
  const { pathname, searchParams } = url
  const daPagina = paginas(metodo, pathname.split('/eu')[1] ?? '', searchParams, corpo)
  if (daPagina) return daPagina
  const daAdministracao = administracao(metodo, pathname.split('/eu')[1] ?? '', searchParams.get('busca'), corpo, searchParams.has('selo'), searchParams.has('decididas'))
  if (daAdministracao) return daAdministracao
  const daProtecao = protecao(metodo, pathname.split('/eu')[1] ?? '', corpo)
  if (daProtecao) return daProtecao
  const dosPerfis = perfis(metodo, pathname.split('/eu')[1] ?? '', corpo)
  if (dosPerfis) return dosPerfis
  const dasPartidas = await partidas(metodo, pathname.split('/eu')[1] ?? '', corpo)
  if (dasPartidas) return dasPartidas
  const dosServidores = await servidores(metodo, pathname.split('/eu')[1] ?? '', corpo, searchParams.get('texto'))
  if (dosServidores) return dosServidores
  if (pathname.endsWith('/eu/retro')) {
    if (metodo !== 'GET') ligacaoDoRetro = metodo === 'PUT' ? corpo : null
    return { ligacao: ligacaoDoRetro }
  }
  if (pathname.endsWith('/eu/canal')) return { canal: null, firebase: { projeto: 'p', remetente: '1', app: 'a', chave: 'c' }, imagens: true, gifs: 'chave-do-klipy' }
  if (pathname.endsWith('/eu/imagens')) return anexos.guardar(corpo)
  if (pathname.endsWith('/eu/conversas')) {
    const ultima = mensagens.at(-1)
    return { conversas: ultima ? [{ amigo: '0', nome: 'Bia', novas: mensagens.filter((m) => m.nova).length, ultima }] : [] }
  }
  if (pathname.endsWith('/lida')) {
    for (const m of mensagens) m.nova = false
    return { ok: true }
  }
  if (pathname.endsWith('/eu/conversas/0')) {
    if (metodo === 'GET') return { mensagens }
    mensagens.push({ id: mensagens.length + 1, minha: true, texto: corpo.texto, em: new Date().toISOString(), reacoes: [], ...anexos.ler(corpo) })
    return { id: mensagens.length }
  }
  if (pathname.includes('/eu/mensagens/') && pathname.endsWith('/reacao')) {
    reagir(mensagens.find((m) => pathname.endsWith(`/${m.id}/reacao`)), corpo)
    return { ok: true }
  }
  if (pathname.includes('/eu/mensagens/')) {
    mensagens = mensagens.filter((m) => !pathname.endsWith(`/${m.id}`))
    return { ok: true }
  }
  if (pathname.endsWith('/releases/latest')) {
    return { tag_name: publicada, body: '- Uma novidade.', assets: [{ name: 'k.apk', browser_download_url: 'x' }] }
  }
  if (pathname.endsWith('/eu/perfil') && metodo === 'PUT') {
    const { foto, ...resto } = corpo
    perfil = { ...perfil, ...resto, ...(foto && { avatar: `data:image/jpeg;base64,${foto}`, fotoEscolhida: true }) }
    return { ok: true }
  }
  if (pathname.endsWith('/eu/perfil')) return { id: 'ana', steamId: '1', nome: 'Ana', avatar: null, administra: true, assinatura: { plano: 'pro', ate: null }, verificacao: 'staff', logins: [{ provedor: 'steam', rotulo: 'Ana' }, { provedor: 'email', rotulo: 'ana@exemplo.com' }], ...perfil }
  if (pathname.endsWith('/email')) return { ok: corpo.humano.startsWith('email-') }
  if (pathname.endsWith('/entrar/opcoes')) return { provedores: ['steam', 'google', 'epic', 'email'], drive: true, humano: PAGINA_HUMANA }
  if (pathname.endsWith('/eu/amigos')) {
    const pessoa = (nome, i) => ({ id: String(i), nome, avatar: null })
    return {
      codigo: 'ABCD2345',
      amigos: ['Bia', 'Caio', 'Duda'].map((nome, i) => ({
        ...pessoa(nome, i),
        verificacao: i === 0 ? 'criador' : null,
        descricao: i === 0 ? 'Só jogo de história.\nChame depois das 21h.' : '',
        estado: ['online', 'ausente', 'offline'][i],
        jogo: i === 0 ? { nome: 'Farol', appId: null, noCelular: true } : null,
        musica: i < 2 ? { nome: 'Maré alta', artista: 'Os Faróis', faixa: null } : null
      })),
      recebidos: [pessoa('Edu', 8), ...(pediram ? [pessoa('Gil', 10)] : [])],
      enviados: [pessoa('Fabi', 9)]
    }
  }
  // Renova quando o aplicativo abre de novo, como na troca de idioma.
  if (/\/eu\/drive(\/renovar)?$/.test(pathname)) return { acesso: 'acesso-certo', segundos: 3600, renovacao: 'x' }
  if (pathname.endsWith('/eu/jogos')) return { jogos: JOGOS }
  if (pathname.endsWith('/eu/conquistas')) {
    await contagens
    const ids = searchParams.get('jogos').split(',')
    return { conquistas: Object.fromEntries(ids.map((id) => [id, { feitas: 7, total: id === '103' ? 7 : 12 }])) }
  }
  if (pathname.includes('/eu/conquistas/')) return { conquistas: LISTA }
  if (pathname.includes('GetGameAchievements')) {
    return { response: { achievements: LISTA.map((c, i) => ({ internal_name: String(i), localized_name: c.nome ?? 'O fim', localized_desc: c.descricao, icon: 'icone.jpg', hidden: c.nome === null, player_percent_unlocked: String(60 / (i + 1)) })) } }
  }
  const pedido = JSON.parse(searchParams.get('input_json') ?? '{}')
  // As capas de muitos jogos vêm em uma consulta. A página pede um jogo só, com tudo.
  if (!pathname.includes('GetItems') || pedido.data_request.include_screenshots) {
    return responderDaLoja(url, (id) => JOGOS.find((j) => j.appId === id)?.nome)
  }
  const { ids } = pedido
  return {
    response: {
      store_items: ids.map(({ appid }) => ({
        appid,
        success: 1,
        assets: { asset_url_format: `${appid}/\${FILENAME}`, library_capsule: 'capa.svg', library_hero: 'arte.svg' },
        basic_info: { short_description: 'Um farol, uma ilha e uma noite longa demais.', developers: [{ name: 'Estúdio Exemplo' }] },
        release: { steam_release_date: 1700000000 }
      }))
    }
  }
}

/** Cópias de dois jogos, feitas por dois computadores. */
const drive = await criarDrive()
const copias = [['100', 'Farol', 'PC da sala'], ['100', 'Farol', 'notebook-da-ana-com-nome-comprido'], ['999', 'Vale do Fim do Mundo', 'PC da sala']]

mkdirSync('capturas', { recursive: true })
const site = await preview({ preview: { port: 0 }, logLevel: 'error' })
const endereco = site.resolvedUrls.local[0]
const navegador = await chromium.launch({
  executablePath: process.env.KYMERA_NAVEGADOR,
  args: ['--use-fake-device-for-media-stream', '--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required']
})
try {
  const pedidos = process.argv.slice(2)
  for (const [nome, [width, height, topo, letra = 1]] of Object.entries(APARELHOS)) {
    if (pedidos.length > 0 && !pedidos.includes(nome)) continue
    const contexto = await navegador.newContext({
      viewport: { width, height },
      deviceScaleFactor: Number(process.env.KYMERA_ESCALA ?? 1),
      hasTouch: nome !== 'dex',
      locale: 'pt-BR',
      permissions: ['microphone', 'camera', 'clipboard-write']
    })
    // Como no Android, que não deixa escolher por onde sai o som.
    await contexto.addInitScript(() => delete HTMLMediaElement.prototype.setSinkId)
    const pagina = await contexto.newPage()
    const erros = []
    pagina.on('pageerror', (e) => erros.push(String(e)))
    pagina.on('console', (m) => m.type() === 'error' && erros.push(m.text()))
    await pagina.route(/steamstatic|steampowered|ornsoft|github|googleapis|klipy|retroachievements/, async (rota) => {
      const url = new URL(rota.request().url())
      if (url.hostname.includes('googleapis')) {
        const pedido = rota.request()
        const resposta = await fetch(drive.endereco + url.pathname + url.search, {
          method: pedido.method(),
          headers: pedido.headers(),
          body: pedido.postDataBuffer() ?? undefined
        })
        const body = Buffer.from(await resposta.arrayBuffer())
        return rota.fulfill({ status: resposta.status, headers: Object.fromEntries(resposta.headers), body })
      }
      const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }
      if (url.hostname === 'static.klipy.com') return rota.fulfill({ body: desenharGif(url.href), contentType: 'image/svg+xml' })
      if (url.hostname === 'api.klipy.com') return rota.fulfill({ json: buscarNoKlipy(url.href), headers })
      if (url.hostname === 'media.retroachievements.org') return rota.fulfill({ body: desenharImagem(url.pathname), contentType: 'image/svg+xml' })
      if (url.hostname === 'retroachievements.org') {
        if (rota.request().method() === 'OPTIONS') return rota.fulfill({ headers })
        const { status, corpo } = retro.responder(url.href)
        return rota.fulfill({ status, json: corpo, headers })
      }
      if (!url.hostname.includes('steamstatic')) {
        const pedido = rota.request()
        if (pedido.method() === 'OPTIONS') return rota.fulfill({ headers: { ...headers, 'Access-Control-Allow-Methods': '*' } })
        const json = await responder(url, pedido.method(), pedido.postDataJSON())
        return rota.fulfill({ json, status: json?.erro ? 400 : 200, headers })
      }
      if (!url.pathname.endsWith('.svg')) {
        return rota.fulfill({ body: desenharImagem(url.pathname), contentType: 'image/svg+xml', headers })
      }
      const id = Number(/(\d+)\/\w+\.svg/.exec(url.pathname)[1])
      const corpo = url.pathname.endsWith('capa.svg') ? capa(id, 300, 450) : capa(id, 960, 310)
      return rota.fulfill({ body: corpo, contentType: 'image/svg+xml', headers })
    })
    const conferir = async (tela) => {
      await pagina.waitForTimeout(150)
      await pagina.screenshot({ path: `capturas/${nome}-${tela}.png` })
      const sobra = await pagina.evaluate(() => {
        const main = document.querySelector('main:not([hidden])')
        return main.scrollWidth - main.clientWidth
      })
      assert.ok(sobra <= 0, `${nome}, ${tela}: a tela passa ${sobra}px da largura`)
      const pequenos = await pagina.evaluate(() =>
        // O toque no nome do amigo vale na linha inteira, e o de uma reação, também em volta dela.
        [...document.querySelectorAll('button:not(.abrir-conversa, .reacoes button)')]
          .filter((b) => b.checkVisibility() && Math.min(b.offsetWidth, b.offsetHeight) < 48)
          .map((b) => `${b.ariaLabel ?? b.textContent} ${b.offsetWidth}x${b.offsetHeight}`)
      )
      assert.deepEqual(pequenos, [], `${nome}, ${tela}: botões menores que 48px`)
    }

    anexos = criarAnexos()
    protecao = criarProtecao()
    // Aqui o número da Bia é zero.
    perfis = criarPerfis('0')
    servidores = criarServidores('ana', anexos, protecao.bloqueou)
    administracao = criarAdministracao()
    // Aqui o número da Bia é zero, e o convite vai pela conversa dela.
    partidas = criarPartidas('ana', async (texto) => {
      mensagens.push({ id: mensagens.length + 1, minha: true, texto, em: new Date().toISOString() })
    }, '0')
    paginas = criarPaginas()
    const retro = criarRetro()
    ligacaoDoRetro = null
    const outroLado = await contexto.newPage()
    const estudio = await criarEstudio((codigo) => outroLado.evaluate(codigo))
    servidores.ligarVoz(estudio, (aviso) => pagina.evaluate((a) => window.kymera.vozAvisou.enviar(a), aviso))
    perfil = {}
    mensagens = MENSAGENS.map((texto, i) => ({
      id: i + 1,
      minha: i % 3 === 0,
      texto,
      em: new Date(Date.now() - (i < 2 ? 86_400_000 : 0) - (4 - i) * 60_000).toISOString(),
      nova: i > 1,
      reacoes: i === 1 ? [{ emoji: '❤️', quantas: 1, minha: true, nomes: ['Ana'] }] : []
    }))
    mensagens[3].minha = false
    drive.arquivos.clear()
    for (const [id, nome, pc] of copias) {
      const appProperties = { kymera: 'save', jogo: `steam:${id}`, nome, resumo: pc, tamanho: '734003', tipo: 'automatica' }
      drive.repetirEm(pc, { appProperties, conteudo: Buffer.from('zip') })
    }

    const vila = {
      jogo: 'a',
      chave: 'nome:vila perdida',
      nome: 'Vila Perdida',
      origem: 'manual',
      segundos: 11.5 * 3600,
      ultimaVez: new Date(Date.now() - 86_400_000).toISOString(),
      dias: ['2026-12-01', '2026-12-02'],
      feitas: { 'horas-1': '2026-12-01T20:00:00.000Z', 'horas-5': '2026-12-02T20:00:00.000Z', 'horas-10': null },
      doSave: {
        appId: '100',
        total: 12,
        feitas: { 1: { nome: 'Conquista 2', descricao: null, icone: null, raridade: 30, feitaEm: '2026-12-02T20:00:00.000Z' } }
      }
    }
    drive.repetirEm('PC da sala', {
      appProperties: { kymera: 'progresso' },
      conteudo: Buffer.from(JSON.stringify({ computador: 'sala', jogos: [vila] }))
    })

    await pagina.goto(endereco)
    await pagina.getByRole('button', { name: 'Entrar com a Steam' }).waitFor()
    await pagina.getByRole('button', { name: /e-mail/ }).waitFor()
    await pagina.waitForTimeout(900)
    await conferir('entrada')
    await mostrarVerificacao(pagina, new URL(endereco).origin)
    await pagina.getByRole('button', { name: /e-mail/ }).click()
    await pagina.getByRole('textbox', { name: 'E-mail' }).fill('ana@exemplo.com')
    const humano = pagina.frameLocator('iframe[title="Verificação humana"]').getByRole('button', { name: 'Sou humano' })
    await humano.waitFor()
    assert.equal(await pagina.getByRole('button', { name: 'Enviar código' }).isDisabled(), true)
    await conferir('verificacao-humana')
    // Com KYMERA_ESCALA, o clique do Playwright erra o lugar dentro do quadro.
    await humano.dispatchEvent('click')
    await pagina.getByRole('button', { name: 'Enviar código' }).click()
    await pagina.getByRole('textbox', { name: 'Código', exact: true }).waitFor()
    await pagina.getByRole('button', { name: 'Cancelar' }).click()
    await pagina.evaluate(() => window.kymera.mudarAbrindo(true))
    await pagina.getByRole('heading', { name: 'Abrindo a sua biblioteca' }).waitFor()
    await conferir('abrindo')
    let soltar
    contagens = new Promise((pronto) => (soltar = pronto))

    await pagina.evaluate(() => {
      localStorage.setItem('sessao-de-teste', 'x')
      const icone = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9" fill="#c86"/><circle cx="4.5" cy="4.5" r="2" fill="#fff"/></svg>')}`
      localStorage.setItem('jogos-de-teste', JSON.stringify([{ pacote: 'exemplo.jogo', nome: 'Vila', icone }]))
    })
    await pagina.reload()
    // Um aparelho com a letra maior e o furo da câmera.
    await pagina.addStyleTag({
      content: `:root { --safe-area-inset-top: ${topo}px; --safe-area-inset-bottom: ${topo ? 16 : 0}px; font-size: ${16 * letra}px !important }`
    })
    const abas = pagina.getByRole('navigation', { name: 'Principal' })
    await pagina.getByText('Jogado por último').waitFor()
    await abas.getByRole('button', { name: 'Perfil' }).click()
    await pagina.getByText('Calculando o seu nível').waitFor()
    await pagina.getByRole('progressbar', { name: 'Contando suas conquistas' }).waitFor()
    await pagina.waitForTimeout(900)
    await conferir('contando')
    soltar()
    await pagina.getByText(/^Nível \d/).waitFor()
    await pagina.getByRole('progressbar').waitFor({ state: 'hidden' })
    await abas.getByRole('button', { name: 'Início' }).click()
    await pagina.getByRole('region', { name: 'Perto dos 100%' }).waitFor()
    await pagina.getByRole('button', { name: 'Jogar Vila' }).waitFor()
    await conferir('inicio')

    await abas.getByRole('button', { name: 'Biblioteca' }).click()
    await pagina.getByText('540 jogos').waitFor()
    await conferir('biblioteca')
    // Voltar de um jogo devolve a pessoa ao mesmo ponto da lista.
    const altura = () => pagina.evaluate(() => Math.round(document.querySelector('main:not([hidden])').scrollTop))
    await pagina.evaluate(() => document.querySelector('main').scrollBy(0, 2000))
    await pagina.waitForTimeout(150)
    const antes = await altura()
    assert.ok(antes > 1000)
    await pagina.locator('.cartao > button').nth(30).evaluate((b) => b.click())
    await pagina.getByRole('button', { name: 'Voltar' }).click()
    assert.ok(Math.abs((await altura()) - antes) < 5, `${nome}: a lista saiu do lugar`)
    await pagina.getByRole('searchbox').fill('ancora')
    await pagina.getByRole('button', { name: /Âncora/ }).click()
    await pagina.getByText('Um farol, uma ilha').waitFor()
    await pagina.getByRole('button', { name: /^GG\.deals.*Melhor preço/ }).waitFor()
    await pagina.getByText('67% recomendam').waitFor()
    await conferir('jogo')
    await pagina.getByRole('button', { name: 'Criar partida', exact: true }).click()
    assert.match(await pagina.getByRole('dialog', { name: 'Criar partida' }).getByLabel('Jogo', { exact: true }).inputValue(), /Âncora/)
    await pagina.getByRole('button', { name: 'Cancelar', exact: true }).click()
    const partes = pagina.getByRole('navigation', { name: 'Partes da página' })
    const dialogo = pagina.getByRole('dialog')
    await partes.getByRole('button', { name: 'Onde comprar' }).click()
    await pagina.getByText('Farol Edição Completa').waitFor()
    await conferir('jogo-onde-comprar')
    await pagina.getByRole('button', { name: 'Criar alerta' }).click()
    await dialogo.getByLabel('Avisar quando custar até').fill('99,90')
    await conferir('jogo-alerta')
    await dialogo.getByRole('button', { name: 'Criar alerta' }).click()
    await pagina.getByRole('button', { name: /^Alerta em/ }).waitFor()
    await partes.getByRole('button', { name: 'Análises' }).click()
    await pagina.getByRole('button', { name: 'Escrever análise' }).click()
    await dialogo.getByRole('button', { name: 'Recomendo', exact: true }).click()
    await dialogo.getByLabel('O que você achou?').fill('Terminei em duas noites e já quero voltar.')
    await conferir('jogo-escrever-analise')
    await dialogo.getByRole('button', { name: 'Publicar' }).click()
    await pagina.getByText('(você)').waitFor()
    await conferir('jogo-analises')
    await pagina.getByRole('button', { name: /^Steam 1/ }).click()
    await pagina.getByText('A ilha parece viva').waitFor()
    await partes.getByRole('button', { name: 'Conquistas' }).click()
    await pagina.getByText('Conquista 1', { exact: true }).waitFor()
    await conferir('jogo-conquistas')
    await partes.getByRole('button', { name: 'Mídia' }).click()
    await conferir('jogo-midia')
    await pagina.getByRole('button', { name: 'Ampliar a captura 1' }).click()
    await conferir('jogo-captura')
    await dialogo.getByRole('button', { name: 'Fechar' }).click()
    await partes.getByRole('button', { name: 'Mods' }).click()
    await pagina.getByText('Mapa em português').waitFor()
    assert.equal(await pagina.getByText('No seu computador').count(), 0)
    await conferir('jogo-mods')
    await pagina.getByRole('button', { name: /Favoritar/ }).click()
    await pagina.keyboard.press('Escape')
    assert.equal(await pagina.getByRole('searchbox').inputValue(), 'ancora')
    await pagina.getByRole('button', { name: 'Favoritos 1' }).waitFor()
    // A busca também acha jogos da loja, que abrem a mesma página.
    await pagina.getByRole('button', { name: 'Ver Farol do Norte' }).click()
    await pagina.getByText('Fora da sua biblioteca').last().waitFor()
    await pagina.getByText('67% recomendam').or(pagina.getByText('75% recomendam')).waitFor()
    await conferir('jogo-de-fora')
    await pagina.getByRole('button', { name: 'Voltar' }).click()

    await abas.getByRole('button', { name: 'Servidores' }).click()
    await conferir('sem-servidores')
    await pagina.getByRole('button', { name: 'Adicionar servidor' }).first().click()
    await pagina.getByLabel('Nome do servidor').fill('Galera')
    await conferir('criar-servidor')
    await pagina.getByRole('button', { name: 'Criar', exact: true }).click()
    await pagina.getByRole('button', { name: 'Opções de Galera' }).click()
    await conferir('opcoes-do-servidor')
    await pagina.getByRole('button', { name: 'Convidar pessoas' }).click()
    await pagina.getByRole('button', { name: 'Criar convite' }).click()
    await pagina.getByText('NOVO-2345').waitFor()
    await conferir('convite')
    await pagina.getByRole('button', { name: 'Fechar', exact: true }).click()
    await pagina.getByRole('button', { name: 'Membros' }).click()
    // Um toque na foto ou no nome abre o mini perfil, e voltar fecha só ele. No DeX, é o mouse.
    const mini = (de) => pagina.getByRole('group', { name: `Mini perfil de ${de}` })
    const apontar = (onde) => (nome === 'dex' ? onde.hover() : onde.tap())
    await apontar(pagina.getByText('Caio', { exact: true }))
    await mini('Caio').getByText('só aparecem para amigos').waitFor()
    await conferir('mini-perfil-no-servidor')
    await pagina.keyboard.press('Escape')
    await mini('Caio').waitFor({ state: 'detached' })
    await pagina.getByRole('button', { name: 'Opções de Caio' }).click()
    await conferir('membros')
    await pagina.getByRole('button', { name: 'Denunciar', exact: true }).click()
    await pagina.getByLabel('Assédio, ameaça ou perseguição').check()
    await pagina.getByLabel('Bloquear também Caio').check()
    await conferir('denunciar')
    await pagina.getByRole('button', { name: 'Enviar denúncia' }).click()
    await pagina.getByText('Você também bloqueou Caio.').waitFor()
    await conferir('denuncia-enviada')
    await pagina.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click()
    await pagina.getByText('Bloqueado por você').waitFor()
    await pagina.getByRole('button', { name: 'Opções de Caio' }).click()
    await pagina.getByRole('button', { name: 'Tornar moderador' }).click()
    await pagina.getByRole('region', { name: 'Moderação' }).getByText('Caio').waitFor()
    // Voltar passa pelos canais antes da lista de servidores.
    await pagina.getByRole('button', { name: 'Voltar' }).click()
    await pagina.getByRole('button', { name: 'geral' }).waitFor()
    await pagina.getByRole('button', { name: 'Voltar' }).click()
    await pagina.getByRole('button', { name: 'Adicionar servidor' }).click()
    await pagina.getByText('Usar convite').click()
    await pagina.getByLabel('Código ou link do convite').fill('tave-2345')
    await pagina.getByText('Taverna do Farol').waitFor()
    await conferir('entrar-em-servidor')
    await pagina.getByRole('button', { name: 'Entrar', exact: true }).click()
    await pagina.getByRole('button', { name: /geral.*3 mensagens novas/ }).click()
    // O Caio foi bloqueado antes, e a mensagem dele só aparece com um toque.
    await pagina.getByRole('button', { name: 'Mostrar', exact: true }).click()
    await pagina.getByText('Vou levar a lanterna.').waitFor()
    await pagina.getByRole('textbox', { name: 'Mensagem em geral' }).fill('Cheguei!')
    await pagina.getByRole('button', { name: 'Enviar' }).click()
    await pagina.getByText('Cheguei!').waitFor()
    await conferir('canal')
    // Uma imagem escolhida e um GIF, no canal.
    await pagina.locator('.conversa input[type=file]').setInputFiles([
      { name: 'praia.png', mimeType: 'image/png', buffer: fazerPng(1600, 900) },
      { name: 'pisca.gif', mimeType: 'image/gif', buffer: GIF_PEQUENO }
    ])
    await pagina.getByRole('button', { name: 'Tirar a imagem 2' }).click()
    await conferir('imagem-para-enviar')
    await pagina.getByRole('button', { name: 'Enviar', exact: true }).click()
    await pagina.locator('[data-mensagem]').getByRole('button', { name: 'Abrir: Imagem de Ana' }).click()
    await pagina.getByRole('dialog', { name: 'Imagem de Ana' }).getByRole('img').waitFor()
    await conferir('imagem-ampliada')
    await pagina.keyboard.press('Escape')
    await pagina.getByRole('dialog', { name: 'Imagem de Ana' }).waitFor({ state: 'detached' })
    await pagina.getByRole('button', { name: 'GIFs' }).click()
    await pagina.getByLabel('Buscar GIF').fill('gato')
    await pagina.getByRole('button', { name: 'gato 1', exact: true }).waitFor()
    await conferir('escolher-gif')
    await pagina.getByRole('button', { name: 'gato 1', exact: true }).click()
    await pagina.getByRole('img', { name: 'GIF: gato 1' }).waitFor()
    await conferir('canal-com-anexos')
    // Um toque na mensagem mostra o que dá para fazer com ela.
    const lanterna = pagina.locator('.mensagem').filter({ hasText: 'Vou levar a lanterna.' })
    await lanterna.getByText('Vou levar').click()
    await lanterna.getByRole('button', { name: 'Reagir' }).click()
    await conferir('reagir')
    await lanterna.getByRole('button', { name: 'palmas aplauso' }).click()
    await lanterna.getByRole('button', { name: '👏 1' }).waitFor()
    await pagina.getByRole('button', { name: 'Opções de geral' }).click()
    await conferir('opcoes-do-canal')
    await pagina.getByRole('button', { name: 'Buscar mensagens' }).click()
    await pagina.getByRole('searchbox', { name: 'Buscar mensagens' }).fill('lanterna')
    await pagina.keyboard.press('Enter')
    await pagina.getByRole('button', { name: /Vou levar a lanterna/ }).waitFor()
    await conferir('buscar-mensagens')
    await pagina.getByRole('button', { name: /Vou levar a lanterna/ }).click()
    await pagina.locator('.achada').waitFor()
    // O gesto de voltar fecha o que está por cima antes de sair do canal.
    await pagina.getByRole('button', { name: 'Opções de geral' }).click()
    await pagina.getByRole('button', { name: 'Mensagens fixadas' }).click()
    await pagina.getByRole('complementary', { name: 'Mensagens fixadas' }).getByText('Bem-vinda!').waitFor()
    await pagina.keyboard.press('Escape')
    await pagina.getByRole('complementary', { name: 'Mensagens fixadas' }).waitFor({ state: 'detached' })
    await pagina.getByRole('button', { name: 'Voltar' }).click()
    await conferir('canais')
    await pagina.getByRole('button', { name: 'Eventos' }).click()
    await pagina.getByText('Nenhuma partida marcada').waitFor()
    await conferir('eventos')
    await pagina.getByRole('button', { name: 'Voltar' }).click()
    await pagina.getByRole('button', { name: 'Jogos em comum' }).click()
    await pagina.getByRole('heading', { name: 'Jogos em comum' }).first().waitFor()
    await conferir('jogos-do-servidor')
    await pagina.getByRole('button', { name: 'Voltar' }).click()

    // Uma chamada: entrar na sala, ver a tela do Caio e continuar nela em outra parte do aplicativo.
    await pagina.getByRole('button', { name: /^Sala da galera/ }).click()
    await pagina.getByRole('button', { name: 'Entrar na sala' }).click()
    // O IP começa oculto, e aqui não há nenhum servidor no meio.
    await pagina.getByRole('alert').getByText('não consegue ocultar o seu IP').waitFor()
    await conferir('sem-ocultar-ip')
    assert.match(erros.pop(), /status of 400/)
    await pagina.evaluate(() => localStorage.setItem('ocultar-ip', 'nao'))
    await pagina.getByRole('button', { name: 'Fechar aviso' }).click()
    await pagina.getByRole('button', { name: 'Entrar na sala' }).click()
    await pagina.locator('.quadro-da-pessoa.falando').filter({ hasText: 'Caio' }).waitFor()
    const comVideo = (rotulo) => pagina.waitForFunction((r) => document.querySelector(`[aria-label="${r}"]`)?.videoWidth > 2, rotulo)
    await comVideo('Câmera de Caio')
    await pagina.getByRole('button', { name: 'Câmera', exact: true }).click()
    await comVideo('Sua câmera')
    await conferir('sala-de-voz')
    await pagina.getByRole('button', { name: 'Câmera', exact: true }).click()
    await pagina.getByRole('button', { name: /^(Volumes e aparelhos|Volume de cada pessoa)$/ }).click()
    await conferir('volumes')
    await pagina.keyboard.press('Escape')
    // Os efeitos sonoros vão para os outros, e os deles chegam aqui.
    await pagina.getByRole('button', { name: 'Efeitos sonoros' }).click()
    await pagina.getByRole('button', { name: 'Palmas' }).click()
    await pagina.getByLabel('Tocou Palmas').waitFor()
    assert.equal(await estudio.pedir('efeito'), 'palmas')
    await estudio.pedir('tocarEfeito', 'buzina')
    await pagina.getByLabel('Tocou Buzina').waitFor()
    await conferir('efeitos-sonoros')
    await pagina.keyboard.press('Escape')
    await conferir('ver-tela')
    await pagina.getByRole('button', { name: 'Ver tela de Caio' }).click()
    await comVideo('Vídeo de Caio')
    await pagina.getByRole('button', { name: 'Sair do modo teatro' }).waitFor()
    await conferir('modo-teatro')
    // Sem toques, os botões somem. Um toque os traz de volta, e o gesto de voltar sai do modo teatro.
    await pagina.locator('.transmissao.parado').waitFor()
    // Com a outra página na frente, a transição não anda sozinha.
    const opacidade = (seletor) =>
      pagina.evaluate((s) => {
        for (const animacao of document.getAnimations()) if (animacao instanceof CSSTransition) animacao.finish()
        return getComputedStyle(document.querySelector(s)).opacity
      }, seletor)
    assert.equal(await opacidade('.pe-do-video'), '0')
    assert.equal(await opacidade('.em-teatro > .controles'), nome === 'deitado' ? '0' : '1')
    await pagina.screenshot({ path: `capturas/${nome}-modo-teatro-parado.png` })
    await pagina.locator('.transmissao').dispatchEvent('pointerdown')
    await pagina.locator('.transmissao:not(.parado)').waitFor()
    await pagina.getByRole('button', { name: 'Abrir o chat' }).click()
    await pagina.getByRole('button', { name: 'Fechar o chat' }).waitFor()
    await conferir('modo-teatro-com-chat')
    // Por cima da imagem, o chat fecha antes. No DeX ele fica ao lado, e Esc sairia direto do modo teatro.
    if (nome === 'dex') await pagina.getByRole('button', { name: 'Fechar o chat' }).click()
    else await pagina.keyboard.press('Escape')
    await pagina.getByRole('button', { name: 'Fechar o chat' }).waitFor({ state: 'detached' })
    await pagina.keyboard.press('Escape')
    await pagina.getByRole('button', { name: 'Ver tela de Caio' }).waitFor()
    await pagina.getByRole('button', { name: 'Destaque' }).click()
    await comVideo('Vídeo de Caio')
    await pagina.getByText('720p 60 FPS', { exact: true }).waitFor()
    await conferir('destaque')
    await pagina.getByRole('button', { name: 'Qualidade', exact: true }).click()
    await pagina.getByLabel('Qualidade do vídeo de Caio').selectOption('480')
    await conferir('qualidade')
    await pagina.keyboard.press('Escape')
    await pagina.getByRole('button', { name: 'Multiview' }).click()
    await comVideo('Vídeo de Duda')
    await conferir('multiview')
    // O chat abre por cima, e o gesto de voltar o fecha.
    await pagina.getByRole('button', { name: 'Abrir o chat' }).click()
    await pagina.getByRole('button', { name: 'Mostrar', exact: true }).click()
    await pagina.getByText('Abri a transmissão!').waitFor()
    await conferir('chat-da-sala')
    await pagina.keyboard.press('Escape')
    await pagina.getByText('Abri a transmissão!').waitFor({ state: 'detached' })
    await pagina.getByRole('button', { name: 'Voltar' }).click()
    await pagina.getByText('Voz conectada').waitFor()
    await pagina.getByRole('button', { name: 'Voltar' }).click()
    await conferir('servidores')

    // Uma versão nova na verificação de rotina: só o botão no topo, que baixa e, na chamada, espera a confirmação.
    await abas.getByRole('button', { name: 'Início' }).click()
    publicada = 'v99.0.0'
    await pagina.evaluate(() => {
      const { atualizacao } = window.kymera
      atualizacao.procurouEm = 1
      atualizacao.opcoes.motor.baixar = (aoProgredir) => {
        aoProgredir(42)
        return new Promise((pronto) => (window.terminarDownload = pronto))
      }
      return window.kymera.procurarAtualizacaoDeNovo()
    })
    const atualizarOKymera = pagina.getByRole('button', { name: 'Atualizar o Kymera para 99.0.0' })
    await atualizarOKymera.waitFor()
    assert.equal(await pagina.getByRole('dialog').count(), 0)
    await conferir('botao-de-atualizar')
    await atualizarOKymera.click()
    await pagina.getByRole('button', { name: 'Baixando… 42%' }).waitFor()
    await conferir('botao-baixando')
    // O download continua com a pessoa em outra tela.
    await abas.getByRole('button', { name: 'Biblioteca' }).click()
    await conferir('botao-na-biblioteca')
    await pagina.evaluate(() => window.terminarDownload())
    await pagina.getByRole('dialog').getByText('Você está em uma chamada. Ao instalar, você sai dela.').waitFor()
    await conferir('atualizar-na-chamada')
    await pagina.getByRole('button', { name: 'Depois' }).click()
    await pagina.getByRole('button', { name: 'Instalar o Kymera 99.0.0' }).waitFor()
    await pagina.evaluate(() => {
      const { atualizacao } = window.kymera
      Object.assign(atualizacao, { nova: null, procurouEm: Date.now() })
      atualizacao.mudar('em-dia')
    })
    publicada = 'v0.0.1'
    await abas.getByRole('button', { name: 'Servidores' }).click()

    await pagina.getByRole('button', { name: 'Microfone' }).click()
    await pagina.getByRole('button', { name: 'Sala da galera' }).click()
    await pagina.getByRole('button', { name: 'Sair da chamada' }).click()
    await pagina.getByRole('button', { name: 'Entrar na sala' }).waitFor()
    await pagina.getByRole('button', { name: 'Voltar' }).click()
    await pagina.getByRole('button', { name: 'Voltar' }).click()

    await abas.getByRole('button', { name: 'Amigos' }).click()
    await pagina.getByText('Bia').waitFor()
    await conferir('amigos')
    // Um pedido novo aparece com um toque, por cima de qualquer tela, e entra na conta da aba.
    pediram = true
    await abas.getByRole('button', { name: 'Biblioteca' }).click()
    await pagina.evaluate(() => {
      const tocar = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function () {
        window.tocou = this.src
        return tocar.call(this)
      }
      document.dispatchEvent(new Event('visibilitychange'))
    })
    const pedidoNovo = pagina.getByRole('status').filter({ hasText: 'Gil quer ser seu amigo' })
    await pedidoNovo.waitFor()
    await pagina.waitForFunction(() => /chat/.test(window.tocou ?? ''))
    await conferir('pedido-de-amizade')
    await pedidoNovo.getByRole('button', { name: 'Ver pedido' }).click()
    await pedidoNovo.waitFor({ state: 'detached' })
    await pagina.getByText('Gil').waitFor()
    pediram = false
    const linhaDaBia = pagina.locator('.lista-amigos li').filter({ hasText: 'Bia' })
    await apontar(nome === 'dex' ? linhaDaBia.locator('.abrir-conversa') : linhaDaBia.locator('.foto'))
    await mini('Bia').getByText('Chame depois das 21h.').waitFor()
    await mini('Bia').getByText('Maré alta').waitFor()
    await conferir('mini-perfil-do-amigo')
    await pagina.keyboard.press('Escape')
    await mini('Bia').waitFor({ state: 'detached' })
    // Um toque longo na linha, que o Android entrega como o botão direito.
    await pagina.getByRole('button', { name: 'Bia Criador de conteúdo verificado', exact: true }).click({ button: 'right' })
    await conferir('toque-longo')
    await pagina.keyboard.press('Escape')

    // Compartilhar, comparar com a Bia e marcar uma partida com ela.
    await pagina.getByRole('button', { name: 'Jogos em comum' }).click()
    await conferir('sem-partilha')
    await pagina.getByRole('button', { name: 'Escolher o que compartilhar' }).click()
    await pagina.getByRole('radio', { name: /^Meus amigos/ }).check()
    await conferir('partilha')
    await pagina.getByRole('button', { name: 'Salvar' }).click()
    await pagina.getByLabel('Comparar com mais alguém').selectOption({ label: 'Bia' })
    await pagina.getByText('2 de 2 possuem').waitFor()
    await pagina.getByLabel('Comparar com mais alguém').selectOption({ label: 'Caio' })
    await pagina.getByText('Caio ainda não compartilha').waitFor()
    await conferir('jogos-em-comum')
    await pagina.getByRole('button', { name: 'Criar partida', exact: true }).click()
    await pagina.getByLabel('Nome da partida').fill('Vigília do farol')
    await conferir('criar-partida')
    await pagina.getByRole('button', { name: 'Enviar convite' }).click()
    await pagina.getByRole('dialog', { name: 'Partida' }).getByText('1/4 jogadores').waitFor()
    await conferir('partida')
    await pagina.getByRole('button', { name: 'Fechar', exact: true }).click()
    await pagina.getByRole('button', { name: 'Voltar' }).click()
    await pagina.getByRole('button', { name: 'Partidas' }).click()
    const praia = pagina.getByRole('article', { name: 'Partida Noite na praia' })
    await praia.getByRole('button', { name: 'Participar' }).click()
    await praia.getByText('2/2 jogadores').waitFor()
    await conferir('partidas')
    await pagina.getByRole('button', { name: 'Cancelar partida' }).click()
    await pagina.getByRole('dialog').getByRole('button', { name: 'Cancelar partida' }).click()
    await pagina.getByText('Vigília do farol').first().waitFor({ state: 'detached' })
    await pagina.getByRole('button', { name: 'Voltar' }).click()
    // O link de uma partida abre o cartão dela.
    await pagina.evaluate(() => window.kymera.receberPartida('MARE2345'))
    await pagina.getByRole('dialog', { name: 'Partida' }).getByText('Noite na praia').waitFor()
    await pagina.getByRole('button', { name: 'Fechar', exact: true }).click()
    // O convite sai da conversa, para o resto do teste começar igual.
    mensagens.splice(MENSAGENS.length)

    await pagina.getByRole('button', { name: 'Adicionar amigo' }).click()
    await pagina.getByText('ABCD-2345').waitFor()
    await conferir('adicionar')
    await pagina.getByRole('button', { name: 'Cancelar', exact: true }).click()

    await abas.getByText('2 mensagens novas').waitFor({ state: 'attached' })
    await pagina.getByRole('button', { name: 'Bia Criador de conteúdo verificado', exact: true }).click()
    await pagina.getByText('Entro às 21h').waitFor()
    const abrirPerfil = pagina.getByTitle('Ver perfil')
    if (nome === 'dex') await abrirPerfil.click()
    else await abrirPerfil.tap()
    const doAmigo = pagina.locator('.do-amigo')
    await doAmigo.getByText('Chame depois das 21h.').waitFor()
    await doAmigo.getByRole('heading', { name: 'Mais jogados' }).waitFor()
    await doAmigo.getByText('Nível 34').waitFor()
    await conferir('perfil-do-amigo')
    await doAmigo.getByRole('button', { name: 'Bloquear' }).scrollIntoViewIfNeeded()
    await conferir('perfil-do-amigo-embaixo')
    await doAmigo.getByRole('button', { name: 'Voltar' }).click()
    await pagina.getByRole('textbox', { name: 'Mensagem para Bia' }).fill('Levo sim!\nAté já.')
    await pagina.getByRole('button', { name: 'Enviar' }).click()
    await pagina.getByText('Levo sim!').waitFor()
    await conferir('conversa')
    // Convidar para o próprio servidor. A Taverna é de outra pessoa.
    await pagina.getByRole('button', { name: 'Opções de Bia' }).click()
    await pagina.getByRole('button', { name: 'Convidar para servidor' }).click()
    assert.equal(await pagina.getByRole('dialog').getByRole('radio').count(), 1)
    await conferir('convidar-amigo')
    await pagina.getByRole('button', { name: 'Enviar convite' }).click()
    await pagina.locator('.cartao-do-convite').getByText('Galera').waitFor()
    await conferir('convite-na-conversa')
    // Um link aberto fora do Kymera pede a confirmação antes de entrar.
    await pagina.evaluate(() => window.kymera.receberConvite('TAVE2345'))
    await pagina.getByText('Você já está nele').last().waitFor()
    await pagina.getByRole('button', { name: 'Cancelar', exact: true }).click()
    await pagina.getByRole('button', { name: 'Ligar para Bia' }).click()
    await pagina.getByText('Esperando Bia…').waitFor()
    await conferir('ligando')
    await pagina.getByRole('button', { name: 'Sair da chamada' }).click()
    await pagina.getByText('Levo sim!').click()
    await pagina.locator('li').filter({ hasText: 'Levo sim!' }).getByRole('button', { name: 'Apagar mensagem' }).click()
    await pagina.getByRole('dialog').getByRole('button', { name: 'Apagar' }).click()
    await pagina.getByText('Levo sim!').waitFor({ state: 'detached' })
    await pagina.getByRole('button', { name: 'Voltar' }).click()
    await abas.getByText('mensagens novas').waitFor({ state: 'detached' })

    await abas.getByRole('button', { name: 'Perfil' }).click()
    await pagina.getByText(/^Nível/).waitFor()
    await conferir('perfil')
    const semRetro = Number((await pagina.locator('.numeros li').filter({ has: pagina.getByText(/^Conquistas?$/) }).locator('strong').innerText()).replace(/\D/g, ''))
    await pagina.getByRole('button', { name: 'Ver todas' }).click()
    await pagina.getByRole('heading', { name: 'Suas conquistas' }).waitFor()
    await conferir('conquistas')
    await pagina.getByRole('button', { name: 'Ligar conta' }).click()
    await dialogo.getByLabel('Seu nome no RetroAchievements').fill('ana')
    await dialogo.getByLabel('Web API Key').fill(CHAVE)
    await conferir('retro-ligar')
    await dialogo.getByRole('button', { name: 'Ligar', exact: true }).click()
    await pagina.getByText('1.245 pontos no hardcore').waitFor()
    assert.deepEqual(ligacaoDoRetro, { usuario: '00ANA', chave: CHAVE })
    await pagina.getByRole('button', { name: /^Sonic the Hedgehog/ }).scrollIntoViewIfNeeded()
    await conferir('retro')
    await pagina.getByRole('button', { name: /^Sonic the Hedgehog/ }).click()
    await dialogo.getByText('Isso foi fácil').waitFor()
    await conferir('retro-jogo')
    await dialogo.getByRole('button', { name: 'Fechar' }).click()
    await pagina.getByRole('button', { name: 'Voltar' }).click()
    // As conquistas do site contam no perfil e no nível.
    const conquistas = async () => Number((await pagina.locator('.numeros li').filter({ has: pagina.getByText(/^Conquistas?$/) }).locator('strong').innerText()).replace(/\D/g, ''))
    if ((await conquistas()) !== semRetro + 87) throw new Error('As conquistas do RetroAchievements não entraram no perfil.')
    await pagina.locator('.atividade').getByRole('button', { name: /Sonic the Hedgehog/ }).first().scrollIntoViewIfNeeded()
    await conferir('retro-no-perfil')
    await pagina.locator('.atividade').getByRole('button', { name: /Sonic the Hedgehog/ }).first().click()
    await dialogo.getByText('Isso foi fácil').waitFor()
    await dialogo.getByRole('button', { name: 'Fechar' }).click()
    await pagina.getByRole('button', { name: 'Editar perfil' }).click()
    await pagina.getByLabel('Arquivo da foto').setInputFiles('../app/build/icon.png')
    await pagina.getByLabel('Descrição').fill('Coop à noite, farol de dia. Se eu sumir, estou procurando a última conquista.')
    await pagina.getByLabel('Zoom').fill('1.4')
    await conferir('editar')
    await pagina.getByRole('button', { name: 'Salvar' }).click()
    await pagina.getByText('Coop à noite').waitFor()
    await pagina.waitForFunction(() => document.querySelector('.foto-perfil img')?.naturalWidth === 320)
    await conferir('perfil-editado')
    await pagina.getByRole('button', { name: 'Saves na nuvem' }).click()
    // O Google abre em outra janela, e a pessoa volta com um código.
    await pagina.evaluate(() => (window.open = () => null))
    await pagina.getByRole('button', { name: 'Ligar o Google Drive' }).click()
    await pagina.getByText('Continue no Google').waitFor()
    await conferir('saves-ligando')
    await pagina.evaluate(() => window.kymera.receberRetorno('br.com.ornsoft.kymera:/entrar?codigo=certo'))
    await pagina.getByText('ana@exemplo.com').waitFor()
    await pagina.locator('.saves summary').filter({ hasText: 'Farol' }).click()
    await conferir('saves')
    const quantas = drive.copias().length
    await pagina.getByRole('button', { name: /^Apagar a cópia/ }).first().click()
    await conferir('saves-apagar')
    await pagina.getByRole('dialog').getByRole('button', { name: 'Apagar' }).click()
    await pagina.getByRole('dialog').waitFor({ state: 'detached' })
    assert.equal(drive.copias().length, quantas - 1)
    await pagina.getByRole('button', { name: 'Voltar' }).click()
    // O progresso de um jogo que só existe no computador.
    await abas.getByRole('button', { name: 'Biblioteca' }).click()
    await pagina.getByRole('searchbox').fill('vila')
    await pagina.getByRole('button', { name: /Vila Perdida/ }).click()
    await pagina.getByText('Este jogo fica no seu computador.').waitFor()
    await pagina.getByRole('button', { name: 'Conquistas', exact: true }).click()
    await pagina.getByText('Faltam 14 h').waitFor()
    await conferir('conquistas-do-kymera')
    const daSteam = pagina.getByRole('region', { name: 'Conquistas na Steam' })
    await daSteam.getByText('1 / 12').waitFor()
    await daSteam.getByText('E mais 1 conquista secreta.').waitFor()
    await daSteam.scrollIntoViewIfNeeded()
    await conferir('conquistas-pelo-save')
    await pagina.getByRole('button', { name: 'Voltar' }).click()
    await abas.getByRole('button', { name: 'Perfil' }).click()
    await pagina.getByRole('button', { name: 'Configurações' }).click()
    const abrirCategoria = (nome) => pagina.getByRole('button', { name: new RegExp(`^${nome}`) }).click()
    const trocarCategoria = async (nome) => {
      await pagina.getByRole('button', { name: 'Voltar' }).click()
      await abrirCategoria(nome)
    }
    await pagina.getByText('Aparência').waitFor()
    await conferir('configuracoes')
    // A busca acha a categoria pelo que há dentro dela, sem os acentos.
    await pagina.getByRole('searchbox').fill('camera')
    await pagina.getByText('Aparência').waitFor({ state: 'detached' })
    await pagina.getByText('Voz e vídeo').waitFor()
    await pagina.getByRole('searchbox').fill('')
    await abrirCategoria('Aparência')
    await pagina.getByRole('switch', { name: 'Fundo preto puro' }).click()
    assert.equal(await pagina.evaluate(() => document.documentElement.dataset.fundo), 'grafite')
    await trocarCategoria('Conta')
    await pagina.getByRole('button', { name: 'Ligar Google' }).waitFor()
    await conferir('conta')
    await trocarCategoria('Notificações')
    await pagina.getByText('Ligado, mesmo com o Kymera fechado.').waitFor()
    await trocarCategoria('Dados e privacidade')
    await pagina.getByRole('switch', { name: /^Conquistas/, checked: true, disabled: false }).click()
    await pagina.getByRole('switch', { name: /^Conquistas/, checked: false, disabled: false }).waitFor()
    await conferir('privacidade')
    assert.equal(perfis.enviados.at(-1)?.celular, true, 'o resumo do celular vai marcado')
    await trocarCategoria('Atividade')
    await pagina.getByRole('switch', { name: 'Mostrar a música do Spotify' }).click()
    await conferir('ligar-musica')
    await pagina.getByRole('button', { name: 'Mostrar a música', exact: true }).click()
    await pagina.getByRole('switch', { name: 'Mostrar a música do Spotify', checked: true }).waitFor()
    await trocarCategoria('Bloqueios e denúncias')
    await pagina.getByRole('list', { name: 'Pessoas bloqueadas' }).getByText('Caio').scrollIntoViewIfNeeded()
    await conferir('bloqueados')
    await pagina.getByRole('button', { name: 'Desbloquear Caio' }).click()
    await pagina.getByText('Você não bloqueou ninguém.').waitFor()
    await pagina.getByRole('button', { name: /^Denúncias e decisões/ }).click()
    await conferir('denuncias')
    await pagina.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click()
    await trocarCategoria('Administração')
    await pagina.getByRole('button', { name: 'Opções de Bia' }).click()
    await conferir('administracao')
    await pagina.getByRole('button', { name: 'Dar selo' }).click()
    await conferir('selo')
    await pagina.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
    await pagina.getByRole('list', { name: 'Pessoas' }).getByRole('img', { name: 'Criador de conteúdo verificado' }).waitFor()
    await pagina.getByRole('button', { name: 'Opções de Bia' }).click()
    await pagina.getByRole('button', { name: 'Dar assinatura' }).click()
    await conferir('assinatura')
    await pagina.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
    await pagina.getByText(/^Kymera\+ até/).waitFor()
    await pagina.getByText('Servidores', { exact: true }).first().click()
    await pagina.getByText('Dono: Bia').waitFor()
    await conferir('administracao-servidores')
    await pagina.getByRole('button', { name: 'Opções de Taverna do Farol' }).click()
    await pagina.getByRole('button', { name: 'Dar selo' }).click()
    await conferir('selo-de-servidor')
    await pagina.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
    await pagina.getByRole('img', { name: 'Comunidade verificada' }).waitFor()
    await pagina.locator('.partes').getByText('Denúncias').click()
    await pagina.getByRole('button', { name: 'Analisar a denúncia sobre Caio' }).first().waitFor()
    await conferir('administracao-denuncias')
    await pagina.getByRole('button', { name: 'Analisar a denúncia sobre Caio' }).first().click()
    await pagina.getByRole('button', { name: 'Mostrar 1 imagem' }).waitFor()
    await conferir('analisar-denuncia')
    await pagina.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click()
    await pagina.getByRole('button', { name: 'Voltar' }).click()
    await abrirCategoria('Voz e vídeo')
    await pagina.getByRole('button', { name: 'Ver a câmera' }).click()
    await pagina.waitForFunction(() => document.querySelector('.teste video')?.videoWidth > 2)
    await pagina.getByLabel('Sua câmera').scrollIntoViewIfNeeded()
    await conferir('aparelhos')
    await pagina.getByRole('button', { name: 'Fechar a câmera' }).click()
    await trocarCategoria('Sobre e atualizações')
    await pagina.getByRole('button', { name: 'Novidades e histórico' }).click()
    await conferir('novidades')
    await pagina.getByText('Versões anteriores').click()
    await pagina.getByRole('heading', { name: '0.18.0' }).waitFor()
    await conferir('historico')
    await pagina.getByRole('button', { name: 'Entendi' }).click()
    publicada = 'v99.0.0'
    await pagina.getByRole('button', { name: 'Procurar' }).click()
    await pagina.getByRole('dialog').getByText('Uma novidade.').waitFor()
    await conferir('atualizacao')
    await pagina.getByRole('button', { name: 'Depois' }).click()
    publicada = 'v0.0.1'

    // O inglês passa pelas mesmas medidas, porque os textos têm outros tamanhos.
    await trocarCategoria('Idioma')
    await pagina.getByRole('radio', { name: 'English' }).click()
    const aba = (rotulo) => pagina.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: new RegExp(`${rotulo}$`) })
    await aba('Library').waitFor()
    assert.equal(await pagina.locator('html').getAttribute('lang'), 'en-US')
    const conferirIngles = async (tela) => {
      await conferir(`en-${tela}`)
      const textos = await lerTela(pagina)
      if (process.env.KYMERA_VER_TEXTOS) console.log(`## ${tela}\n${textos.join('\n')}`)
      assert.deepEqual(acharPortugues(textos), [], `${nome}: em português na tela "${tela}"`)
    }
    for (const rotulo of ['Home', 'Library', 'Servers', 'Friends', 'Profile']) {
      await aba(rotulo).click()
      await conferirIngles(rotulo.toLowerCase())
    }
    await pagina.getByRole('button', { name: 'Settings' }).click()
    await conferirIngles('configuracoes')
    for (const categoria of ['Account', 'Data and privacy', 'Activity', 'Notifications', 'Appearance', 'Voice and video', 'About and updates', 'Language']) {
      await pagina.getByRole('button', { name: categoria }).first().click()
      await conferirIngles(categoria.toLowerCase().replaceAll(' ', '-'))
      if (categoria !== 'Language') await pagina.getByRole('button', { name: 'Back' }).click()
    }
    await pagina.getByRole('radio', { name: 'Português (Brasil)' }).click()
    await pagina.getByRole('navigation', { name: 'Principal' }).waitFor()
    await pagina.getByRole('button', { name: 'Perfil', exact: true }).click()
    await pagina.getByRole('button', { name: 'Configurações' }).click()
    await abrirCategoria('Conta')
    await pagina.getByRole('button', { name: 'Sair', exact: true }).click()
    await pagina.getByRole('dialog').getByRole('button', { name: 'Sair' }).click()
    await pagina.getByRole('button', { name: 'Entrar com a Steam' }).waitFor()

    assert.deepEqual(erros, [], `${nome}: erros na página`)
    console.log(`${nome}: certo`)
    await contexto.close()
  }
} finally {
  await navegador.close()
  await site.close()
  drive.fechar()
}
