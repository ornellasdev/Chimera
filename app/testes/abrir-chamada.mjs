// Faz uma chamada no aplicativo de verdade. Uso: node testes/abrir-chamada.mjs [executável] [pasta das capturas]
import assert from 'node:assert/strict'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright-core'
import { criarEstudio, janelaEscondida } from './estudio-de-mentira.mjs'
import { criarServidor } from './servidor-de-mentira.mjs'

const [executavel, capturas] = process.argv.slice(2)
const pasta = realpathSync.native(mkdtempSync(join(tmpdir(), 'kymera-')))
/** Com os aparelhos de som do computador, dá para conferir também o som da tela no Linux. */
const somDeVerdade = Boolean(process.env.KYMERA_SOM_DE_VERDADE)
const servidor = await criarServidor()
const args = [
  `--user-data-dir=${join(pasta, 'dados')}`,
  '--lang=pt-BR',
  // Um microfone que apita. A permissão continua sendo pedida ao Kymera.
  ...(somDeVerdade ? [] : ['--use-fake-device-for-media-stream']),
  // Os dois lados estão neste computador, e a rede de teste não resolve nomes .local.
  '--disable-features=WebRtcHideLocalIpsWithMdns',
  '--autoplay-policy=no-user-gesture-required'
]
if (process.env.KYMERA_SEM_SANDBOX) args.push('--no-sandbox')
const env = {
  ...process.env,
  KYMERA_PASTA_STEAM: join(pasta, 'sem-steam'),
  KYMERA_PASTA_EPIC: join(pasta, 'sem-epic'),
  KYMERA_REGISTRO_GOG: join(pasta, 'sem-gog.reg'),
  KYMERA_SERVIDOR: servidor.endereco,
  KYMERA_ATUALIZACOES: ''
}
const app = await _electron.launch(executavel ? { executablePath: executavel, args, env } : { args: ['.', ...args], env })
const erros = []
let principal = ''
app.process().stderr.on('data', (texto) => (principal += texto))
const botao = (lugar, nome) => lugar.getByRole('button', { name: nome, exact: true })
/** Espera a medida passar no teste, por até 15 segundos. */
const esperar = async (o_que, medir) => {
  for (let i = 0; i < 75; i++) {
    if (await medir()) return
    await new Promise((pronto) => setTimeout(pronto, 200))
  }
  assert.fail(`Não aconteceu: ${o_que}`)
}

try {
  const pagina = await app.firstWindow()
  pagina.setDefaultTimeout(15_000)
  await pagina.setViewportSize({ width: 1440, height: 860 })
  pagina.on('pageerror', (e) => erros.push(e.message))
  pagina.on('console', (m) => m.type() === 'error' && !m.location().url.startsWith('capa:') && erros.push(`${m.text()} ${m.location().url}`))
  const foto = async (nome) => {
    if (capturas) await pagina.screenshot({ path: join(capturas, `${nome}.png`) })
  }
  const estudio = await criarEstudio(await janelaEscondida(app))
  // Guarda o nome de cada som que o Kymera toca.
  await pagina.evaluate(() => {
    globalThis.tocados = []
    const { play } = HTMLMediaElement.prototype
    HTMLMediaElement.prototype.play = function () {
      const [, nome] = /([a-z-]+?)-[^/]*\.ogg$/.exec(this.src) ?? []
      if (nome) globalThis.tocados.push(nome)
      if (nome === 'toque') globalThis.toque = this
      return play.call(this)
    }
  })
  const tocados = () => pagina.evaluate(() => globalThis.tocados.splice(0))
  /** Espera estes sons, na ordem, e nenhum outro. */
  const ouvir = async (...nomes) => {
    const ouvidos = []
    await esperar(`tocar ${nomes}`, async () => ouvidos.push(...(await tocados())) >= nomes.length)
    assert.deepEqual(ouvidos, nomes)
  }
  servidor.ligarVoz(estudio, (aviso) =>
    app.evaluate(({ BrowserWindow }, dados) => {
      for (const janela of BrowserWindow.getAllWindows()) janela.webContents.send('voz:avisou', dados)
    }, aviso)
  )

  await app.evaluate(({ shell }) => {
    shell.openExternal = async (endereco) => void fetch(endereco)
  })
  await botao(pagina, 'Entrar com a Steam').click()
  await botao(pagina, 'Perfil').click()
  await pagina.getByRole('heading', { level: 1, name: 'Ana' }).waitFor()
  const lateral = pagina.getByRole('complementary', { name: 'Servidores' })
  await botao(lateral, 'Adicionar servidor').click()
  await pagina.getByText('Usar convite').click()
  await pagina.getByLabel('Código ou link do convite').fill('tave-2345')
  await botao(pagina.getByRole('dialog'), 'Entrar').click()

  // A sala mostra quem está nela antes de a pessoa entrar.
  const canais = pagina.getByRole('navigation', { name: 'Taverna do Farol' })
  await canais.getByText('Caio').waitFor()
  await botao(canais, 'Sala da galera').click()
  const sala = pagina.getByRole('region', { name: 'Sala da galera' })

  // O IP começa oculto. Sem nenhum servidor no meio, a chamada nem começa.
  await botao(sala, 'Entrar na sala').click()
  await pagina.getByRole('alert').getByText('não consegue ocultar o seu IP').waitFor()
  await botao(pagina.getByRole('alert'), 'Fechar aviso').click()
  await botao(pagina, 'Configurações').click()
  await botao(pagina, 'Dados e privacidade').click()
  const ocultar = pagina.getByRole('switch', { name: 'Ocultar meu IP' })
  assert.ok(await ocultar.isChecked())
  await foto('ocultar-ip')
  await ocultar.uncheck()
  // A escolha dos aparelhos, com os de mentira do navegador.
  await botao(pagina, 'Voz e vídeo').click()
  const microfones = pagina.getByRole('combobox', { name: 'Microfone' })
  await botao(pagina, 'Testar microfone').click()
  await esperar('a barra do microfone se mexer', () => pagina.getByLabel('Volume do microfone').evaluate((m) => m.value > 0.02))
  if (!somDeVerdade) {
    await microfones.selectOption('Fake Audio Input 2')
    await esperar('o teste seguir no outro microfone', () => pagina.getByLabel('Volume do microfone').evaluate((m) => m.value > 0.02))
    await pagina.getByLabel('Saída de som').selectOption('Fake Audio Output 2')
    await botao(pagina, 'Tocar um som').click()
    await pagina.getByLabel('Câmera', { exact: true }).selectOption({ index: 1 })
  }
  await botao(pagina, 'Ver a câmera').click()
  const espelho = pagina.getByLabel('Sua câmera')
  await esperar('a câmera aparecer', () => espelho.evaluate((v) => v.videoWidth > 2))
  await espelho.scrollIntoViewIfNeeded()
  await foto('aparelhos')
  await botao(pagina, 'Ouvir: Avisos da chamada').scrollIntoViewIfNeeded()
  await pagina.getByRole('slider', { name: 'Toque da chamada' }).fill('50')
  await foto('sons-da-chamada')
  await tocados()
  await botao(pagina, 'Ouvir: Toque da chamada').click()
  await botao(pagina, 'Ouvir: Avisos da chamada').click()
  await botao(pagina, 'Ouvir: Efeitos sonoros').click()
  await ouvir('toque', 'entrou', 'vitoria')
  assert.equal(await pagina.getByRole('alert').count(), 0)
  await botao(lateral, 'Taverna do Farol').click()
  await botao(canais, 'Sala da galera').click()
  await sala.getByText('pode ver o seu IP').waitFor()

  await botao(sala, 'Entrar na sala').click()
  const painel = canais.locator('footer.voz')
  await painel.getByText('Voz conectada').waitFor()
  await esperar('a voz chegar do outro lado', async () => (await estudio.pedir('recebido')).som > 0)
  // O Caio apita sem parar, então conta como falando, e a câmera dele abre sozinha.
  const quadro = (nome) => sala.locator('.quadro-da-pessoa').filter({ hasText: nome })
  await quadro('Caio').getByLabel('Falando').waitFor()
  const comImagem = (video) => () => video.evaluate((v) => v.videoWidth > 2)
  await esperar('a câmera do Caio aparecer', comImagem(sala.getByLabel('Câmera de Caio')))
  await quadro('Duda').getByLabel('Microfone desligado').waitFor()
  // O chat da sala fica ao lado das pessoas.
  const chat = sala.getByRole('complementary', { name: 'Chat da sala' })
  await chat.getByText('Abri a transmissão!').waitFor()
  await esperar('o tempo de resposta aparecer', async () => /\d+ ms/.test(await painel.innerText()))
  await foto('sala-de-voz')
  await ouvir('entrou')

  // Os efeitos sonoros tocam para todos, e a sala mostra de quem foi cada um.
  await botao(sala, 'Efeitos sonoros').click()
  await botao(sala, 'Palmas').click()
  await quadro('Ana').getByLabel('Tocou Palmas').waitFor()
  await esperar('o efeito chegar do outro lado', async () => (await estudio.pedir('efeito')) === 'palmas')
  await estudio.pedir('tocarEfeito', 'um-que-ainda-nao-existe')
  await estudio.pedir('tocarEfeito', 'buzina')
  await quadro('Caio').getByLabel('Tocou Buzina').waitFor()
  await foto('efeitos-sonoros')
  await ouvir('palmas', 'buzina')
  await pagina.keyboard.press('Escape')
  await quadro('Caio').getByLabel('Tocou Buzina').waitFor({ state: 'detached' })

  // A conexão com o Caio cai e volta, e cada coisa tem o seu som.
  await estudio.pedir('cair', { segundos: 4 })
  await ouvir('caiu')
  await ouvir('voltou')
  await esperar('a câmera do Caio voltar', comImagem(sala.getByLabel('Câmera de Caio')))

  // Quem começa a transmitir ganha o botão na hora, e nada chega antes do clique. A imagem abre no modo teatro.
  const verCaio = botao(sala, 'Ver tela de Caio')
  servidor.mudarTela('caio', false)
  await verCaio.waitFor({ state: 'detached' })
  servidor.mudarTela('caio', true)
  await verCaio.waitFor({ timeout: 2_000 })
  assert.equal(await sala.getByRole('figure').count(), 0)
  await foto('ver-tela')
  await verCaio.click()
  const noTeatro = sala.getByRole('figure', { name: 'Transmissão de Caio' })
  await esperar('a imagem abrir no modo teatro', comImagem(noTeatro.locator('video')))
  const daJanela = await pagina.evaluate(() => innerWidth)
  assert.equal((await noTeatro.boundingBox()).width, daJanela, 'a imagem vai de ponta a ponta')
  assert.equal(await lateral.isVisible(), false)
  await foto('modo-teatro')
  const pe = noTeatro.locator('.pe-do-video')
  await esperar('os botões da imagem sumirem', () => pe.evaluate((p) => getComputedStyle(p).opacity === '0'))
  await foto('modo-teatro-parado')
  await noTeatro.hover()
  await esperar('os botões da imagem voltarem', () => pe.evaluate((p) => getComputedStyle(p).opacity === '1'))
  await botao(sala, 'Abrir o chat').click()
  await chat.getByText('Abri a transmissão!').waitFor()
  assert.ok((await noTeatro.boundingBox()).width < daJanela, 'o chat fica ao lado da imagem')
  await foto('modo-teatro-com-chat')
  await botao(chat, 'Fechar o chat').click()
  // Esc fecha o menu primeiro e depois volta para a sala.
  await botao(noTeatro, 'Qualidade').click()
  await pagina.keyboard.press('Escape')
  await botao(noTeatro, 'Sair do modo teatro').waitFor()
  await botao(sala, 'Microfone').click()
  await botao(sala, 'Microfone').click()
  await pagina.keyboard.press('Escape')
  await verCaio.waitFor()
  await lateral.waitFor()

  // A transmissão do Caio, em destaque, com o que ele joga, o volume e a qualidade.
  await botao(sala, 'Ver 2 transmissões').click()
  await foto('escolher-transmissao')
  await botao(sala, 'Caio').click()
  const doCaio = sala.getByRole('figure', { name: 'Transmissão de Caio' })
  const video = doCaio.getByLabel('Vídeo de Caio', { exact: true })
  await video.waitFor()
  await esperar('a imagem aparecer', comImagem(video))
  // O selo mostra a qualidade escolhida, e não a que chega: aqui são 360 linhas a 10 quadros.
  await doCaio.getByText('720p 60 FPS', { exact: true }).waitFor()
  assert.equal(await chat.count(), 0, 'o chat começa fechado para a transmissão ficar grande')
  await doCaio.getByLabel('Volume da transmissão de Caio').fill('40')
  await foto('destaque')
  // Do Destaque para o modo teatro e de volta.
  await botao(doCaio, 'Modo teatro').click()
  await lateral.waitFor({ state: 'hidden' })
  await botao(doCaio, 'Sair do modo teatro').click()
  await lateral.waitFor()
  await video.waitFor()
  await botao(doCaio, 'Qualidade').click()
  assert.deepEqual(await doCaio.getByLabel('Qualidade do vídeo de Caio').getByRole('option').allInnerTexts(), ['Automática', '720p', '480p', '360p'])
  await doCaio.getByLabel('Qualidade do vídeo de Caio').selectOption('480p')
  await doCaio.getByLabel('Quadros por segundo do vídeo de Caio').selectOption('15')
  await esperar('o pedido chegar a quem transmite', async () => JSON.stringify(await estudio.pedir('pedida')) === '{"altura":480,"quadros":15}')
  await doCaio.getByText('480p 15 FPS', { exact: true }).waitFor()
  await foto('qualidade')
  await pagina.keyboard.press('Escape')
  // A janela por cima dos outros programas abre e fecha.
  const porCima = () => pagina.evaluate(() => document.pictureInPictureElement?.videoWidth ?? 0)
  await botao(doCaio, 'Janela por cima dos outros programas').click()
  await esperar('a janela por cima abrir', async () => (await porCima()) > 2)
  await botao(doCaio, 'Janela por cima dos outros programas').click()
  await esperar('a janela por cima fechar', async () => (await porCima()) === 0)
  await botao(doCaio, 'Trocar de transmissão').click()
  await botao(doCaio, 'Duda').click()
  const daDuda = sala.getByRole('figure', { name: 'Transmissão de Duda' })
  await esperar('a outra transmissão aparecer', comImagem(daDuda.getByLabel('Vídeo de Duda', { exact: true })))

  // As duas ao mesmo tempo, com o som só da que está grande.
  await botao(sala, 'Multiview').click()
  await esperar('a transmissão do Caio voltar', comImagem(video))
  await botao(doCaio, 'Ligar o som de Caio').waitFor()
  await botao(doCaio, 'Pôr Caio em destaque').click()
  await botao(doCaio, 'Desligar o som de Caio').waitFor()
  await botao(daDuda, 'Ligar o som de Duda').waitFor()
  await esperar('as duas imagens continuarem', async () => (await comImagem(video)()) && (await comImagem(daDuda.locator('video'))()))
  await foto('multiview')
  await botao(doCaio, 'Deixar todas do mesmo tamanho').click()
  await foto('multiview-iguais')
  await botao(doCaio, 'Caio em tela cheia').click()
  await botao(doCaio, 'Sair da tela cheia').click()

  // O overlay mostra a mesma chamada por cima do jogo, e os botões dele valem no Kymera.
  await botao(pagina, 'Configurações').click()
  await botao(pagina, 'Overlay').click()
  await foto('ajustes-do-overlay')
  await botao(pagina, 'Experimentar agora').click()
  const doOverlay = (nome) => app.windows().find((j) => j.url().endsWith(`#${nome}`))
  await esperar('o painel do overlay abrir', () => Boolean(doOverlay('painel')))
  const overlay = doOverlay('painel')
  overlay.setDefaultTimeout(15_000)
  overlay.on('pageerror', (e) => erros.push(e.message))
  await overlay.getByRole('heading', { name: 'Sala da galera' }).waitFor()
  await esperar('a imagem chegar ao overlay', () => overlay.locator('video').evaluate((v) => v.videoWidth > 2))
  const naColuna = pagina.getByRole('complementary', { name: 'Amigos' }).locator('footer')
  for (const titulo of ['Ligar o microfone', 'Desligar o microfone']) {
    await botao(overlay, 'Microfone').click()
    await naColuna.getByTitle(titulo).waitFor()
  }
  const chatDoOverlay = overlay.getByRole('region', { name: 'Chat' })
  await botao(chatDoOverlay, 'Fixar no jogo').click()
  await overlay.getByLabel('Mensagem').fill('Oi, direto do jogo')
  await overlay.getByLabel('Mensagem').press('Enter')
  await chatDoOverlay.getByText('Oi, direto do jogo').waitFor()
  if (capturas) await overlay.screenshot({ path: join(capturas, 'overlay.png') })
  assert.ok(doOverlay('fixo'))
  // Sem um jogo aberto, as janelas somem junto com o painel.
  await botao(overlay, 'Fechar overlay').click()
  await esperar('o overlay sumir', () => !doOverlay('painel') && !doOverlay('fixo'))
  assert.equal(await pagina.getByRole('switch', { name: 'Chat' }).isChecked(), true)
  await botao(lateral, 'Taverna do Farol').click()
  await botao(canais, 'Sala da galera').click()

  // A Ana transmite a própria tela, e a imagem chega do outro lado.
  await botao(sala, 'Transmitir a tela').click()
  const escolha = pagina.getByRole('dialog', { name: 'Transmitir a tela' })
  await escolha.getByRole('radio').first().waitFor()
  assert.deepEqual(await escolha.getByLabel('Qualidade da sua tela').getByRole('option').allInnerTexts(), ['720p 60 FPS'])
  await foto('escolher-tela')
  await botao(escolha, 'Transmitir').click()
  await botao(sala, 'Parar de transmitir').waitFor()
  await esperar('a tela chegar do outro lado', async () => (await estudio.pedir('recebido')).quadros > 3)
  // A pessoa vê o que transmite, para quem vai e com que qualidade.
  await botao(sala, 'Sala').click()
  await esperar('a prévia aparecer', comImagem(quadro('Ana').getByLabel('Sua tela', { exact: true })))
  await botao(quadro('Ana'), 'Ver a transmissão de você').click()
  const minha = sala.getByRole('figure', { name: 'A sua transmissão' })
  await minha.getByText('Vendo agora: Caio.').waitFor()
  await botao(minha, 'Qualidade').click()
  await minha.getByLabel('Qualidade da sua tela').waitFor()
  assert.doesNotMatch((await minha.innerText()).replaceAll('720p 60 FPS', ''), /FPS|bps/, 'só a qualidade escolhida aparece')
  await foto('transmitindo')
  // Em uma máquina lenta, o vídeo encolhe sozinho, e aí a pessoa precisa ver o motivo.
  const segurando = minha.getByText(/^(A internet|Este aparelho) está segurando a qualidade\.$/)
  const chegaCom = (altura) => async () => {
    const chegou = (await estudio.pedir('recebido')).altura
    return chegou === altura || (chegou > 0 && chegou < altura && (await segurando.isVisible()))
  }
  await esperar('a tela chegar com a qualidade escolhida', chegaCom(720))
  await estudio.pedir('pedirQualidade', { altura: 360, quadros: 15 })
  await esperar('valer o pedido de quem assiste', chegaCom(360))
  await pagina.keyboard.press('Escape')
  if (somDeVerdade) {
    // O programa que toca no computador chega, e a voz do Caio, que o próprio Kymera toca, não.
    await esperar('o som do computador chegar', async () => (await estudio.pedir('ultimoSom', { tom: 440 })) > -60)
    const caio = await estudio.pedir('ultimoSom', { tom: 1000 })
    assert.ok(caio < -80, `a voz da chamada voltou para ela, com ${caio} dB`)
  } else {
    // O navegador só enxerga o microfone de mentira, então o som da tela falta e a pessoa é avisada.
    if (process.platform !== 'win32') await pagina.getByText('sem o som do computador').waitFor()
    if (await pagina.getByRole('alert').count()) await botao(pagina.getByRole('alert'), 'Fechar aviso').click()
  }

  // A câmera vai junto com a tela, e a troca de aparelho vale no meio da chamada.
  await botao(sala, 'Sala').click()
  const antesDaCamera = (await estudio.pedir('recebido')).quadros
  await botao(sala, 'Câmera').click()
  await quadro('Ana').getByLabel('Sua câmera').waitFor()
  await esperar('a câmera e a tela chegarem juntas', async () => {
    const { daCamera, quadros } = await estudio.pedir('recebido')
    return daCamera > 3 && quadros > antesDaCamera
  })
  await foto('com-camera')
  await botao(sala, 'Parar de transmitir').click()
  await botao(sala, 'Transmitir a tela').waitFor()
  if (!somDeVerdade) {
    await botao(sala, 'Escolher microfone e som').click()
    await sala.getByLabel('Microfone', { exact: true }).and(sala.locator('select')).selectOption('Fake Audio Input 1')
    await sala.getByLabel('Saída de som').selectOption('Fake Audio Output 1')
    await sala.getByLabel('Câmera', { exact: true }).and(sala.locator('select')).selectOption('')
    await foto('aparelhos-na-chamada')
    await pagina.keyboard.press('Escape')
    const trocado = await estudio.pedir('recebido')
    await esperar('a voz e a câmera continuarem', async () => {
      const agora = await estudio.pedir('recebido')
      return agora.som > trocado.som && agora.daCamera > trocado.daCamera + 3
    })
  }
  await botao(sala, 'Câmera').click()
  await quadro('Ana').getByLabel('Sua câmera').waitFor({ state: 'detached' })
  await botao(sala, 'Volume de cada pessoa').click()
  await sala.getByLabel('Volume de Caio').fill('30')
  await foto('volumes')
  await pagina.keyboard.press('Escape')

  // Sem microfone, nada é dito.
  await botao(painel, 'Microfone').click()
  await quadro('Ana').getByLabel('Microfone desligado').waitFor()
  await new Promise((pronto) => setTimeout(pronto, 1000))
  const antes = (await estudio.pedir('recebido')).som
  await new Promise((pronto) => setTimeout(pronto, 1000))
  assert.ok((await estudio.pedir('recebido')).som - antes < 1e-4, 'o microfone desligado não pode enviar som')
  await botao(painel, 'Som da chamada').click()
  await botao(painel, 'Microfone').click()
  assert.equal(await botao(painel, 'Som da chamada').getAttribute('aria-pressed'), 'true')

  // A chamada continua em outra tela, e o nome da sala traz de volta.
  await botao(pagina, 'Biblioteca').click()
  await botao(pagina, 'Esconder amigos').click()
  const solta = pagina.locator('.voz-solta')
  await solta.getByText('Voz conectada').waitFor()
  await foto('chamada-na-biblioteca')
  await solta.getByRole('button', { name: /Sala da galera/ }).click()
  await botao(sala, 'Sair da chamada').click()
  await botao(sala, 'Entrar na sala').waitFor()
  await painel.waitFor({ state: 'detached' })
  // Quem sai continua lendo o chat.
  await chat.getByText('Abri a transmissão!').waitFor()
  await foto('fora-da-sala')
  await ouvir('saiu')

  // A Bia liga, e a Ana atende.
  const biaNaSala = (entrou) =>
    app.evaluate(({ BrowserWindow }, entrou) => {
      const bia = { id: 'bia', nome: 'Bia', avatar: null, mudo: false, surdo: false, tela: false, camera: false, entrou, eu: false }
      for (const janela of BrowserWindow.getAllWindows()) {
        janela.webContents.send('voz:mudou', { disponivel: true, chamadas: [{ amigo: 'bia', pessoas: [bia] }] })
      }
    }, entrou)
  await tocados()
  await biaNaSala(1)
  await pagina.getByRole('alertdialog', { name: 'Bia está ligando' }).waitFor()
  await ouvir('toque')
  const toque = () => pagina.evaluate(() => ({ volume: toque.volume, repete: toque.loop, parado: toque.paused }))
  assert.deepEqual(await toque(), { volume: 0.5, repete: true, parado: false })
  await foto('chamada-recebida')
  await botao(pagina, 'Atender').click()
  await esperar('o toque parar', async () => (await toque()).parado)
  // A ligação com um amigo tem as mesmas três telas.
  const comBia = pagina.getByRole('region', { name: 'Bia', exact: true })
  const chatDaBia = comBia.getByRole('complementary', { name: 'Chat da sala' })
  await botao(comBia, 'Sair da chamada').waitFor()
  await comBia.getByTitle('2 pessoas').waitFor()
  await chatDaBia.getByText('Vi! Valeu cada hora.').waitFor()
  await foto('chamada-com-amigo')
  await botao(comBia, 'Ver tela de Bia').click()
  await comBia.getByText('720p 60 FPS', { exact: true }).waitFor()
  await foto('chamada-com-amigo-e-tela')
  await botao(comBia, 'Abrir o chat').click()
  const [video1, chat1] = [await comBia.getByRole('figure').boundingBox(), await chatDaBia.boundingBox()]
  assert.ok(chat1.x >= video1.x + video1.width, 'o chat não pode cobrir o vídeo')
  await botao(chatDaBia, 'Fechar o chat').click()
  // Em uma janela pequena, tudo continua ao alcance.
  await pagina.setViewportSize({ width: 960, height: 640 })
  await foto('janela-pequena')
  await botao(comBia, 'Sala').click()
  await foto('janela-pequena-sala')
  // Na tela da chamada, os controles não se repetem embaixo.
  assert.equal(await solta.isVisible(), false)
  await botao(comBia, 'Sair da chamada').click()
  await comBia.getByRole('textbox', { name: 'Mensagem para Bia' }).waitFor()

  // A Bia fica mais alguns segundos na sala, e isso não é outra ligação. Quando ela liga de novo, toca.
  const tocando = pagina.getByRole('alertdialog', { name: 'Bia está ligando' })
  await biaNaSala(1)
  await new Promise((pronto) => setTimeout(pronto, 1000))
  assert.equal(await tocando.count(), 0, 'a chamada encerrada não pode tocar')
  await biaNaSala(10_000_000)
  await tocando.waitFor()
  assert.deepEqual(erros, [])
  console.log('A chamada funciona do começo ao fim.')
} catch (erro) {
  const pagina = app.windows()[0]
  if (capturas) await pagina?.screenshot({ path: join(capturas, 'falha.png') }).catch(() => {})
  console.error(erros, principal.split('\n').filter((l) => !l.includes(':ERROR:')).join('\n'))
  throw erro
} finally {
  await app.close()
  servidor.fechar()
  rmSync(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
