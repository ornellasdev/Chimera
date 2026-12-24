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
  await canais.getByRole('button', { name: /^Sala da galera/ }).click()
  const sala = pagina.getByRole('region', { name: 'Sala da galera' })

  // O IP começa oculto. Sem nenhum servidor no meio, a chamada nem começa.
  await botao(sala, 'Entrar na sala').click()
  await pagina.getByRole('alert').getByText('não consegue ocultar o seu IP').waitFor()
  await botao(pagina.getByRole('alert'), 'Fechar aviso').click()
  await botao(pagina, 'Configurações').click()
  const ocultar = pagina.getByRole('checkbox', { name: 'Ocultar meu IP' })
  assert.ok(await ocultar.isChecked())
  await foto('ocultar-ip')
  await ocultar.uncheck()
  // A escolha dos aparelhos, com os de mentira do navegador.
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
  assert.equal(await pagina.getByRole('alert').count(), 0)
  await botao(lateral, 'Taverna do Farol').click()
  await canais.getByRole('button', { name: /^Sala da galera/ }).click()
  await sala.getByText('pode ver o seu IP').waitFor()

  await botao(sala, 'Entrar na sala').click()
  const painel = pagina.getByRole('complementary', { name: 'Amigos' }).locator('footer')
  await painel.getByText('Voz conectada').waitFor()
  await esperar('a voz chegar do outro lado', async () => (await estudio.pedir('recebido')).som > 0)
  // O Caio apita sem parar, então conta como falando.
  await sala.locator('.falando').filter({ hasText: 'Caio' }).waitFor()
  await foto('sala-de-voz')

  await botao(sala, 'Assistir').click()
  const video = sala.getByLabel('Vídeo de Caio', { exact: true })
  await video.waitFor()
  await esperar('a imagem aparecer', () => video.evaluate((v) => v.videoWidth > 2))
  // A qualidade que chega fica à vista, e quem assiste pode pedir outra.
  await sala.getByText(/^360p, \d+ FPS, [\d,]+ [kM]bps$/).waitFor()
  await sala.getByLabel('Qualidade do vídeo de Caio').selectOption('480p')
  await sala.getByLabel('Quadros por segundo do vídeo de Caio').selectOption('15')
  await esperar('o pedido chegar a quem transmite', async () => JSON.stringify(await estudio.pedir('pedida')) === '{"altura":480,"quadros":15}')
  await foto('vendo-a-tela')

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
  for (const titulo of ['Ligar o microfone', 'Desligar o microfone']) {
    await botao(overlay, 'Microfone').click()
    await painel.getByTitle(titulo).waitFor()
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
  await canais.getByRole('button', { name: /^Sala da galera/ }).click()
  await botao(sala, 'Parar de ver Caio').click()
  await video.waitFor({ state: 'detached' })

  // A Ana transmite a própria tela, e a imagem chega do outro lado.
  await botao(sala, 'Transmitir a tela').click()
  const escolha = pagina.getByRole('dialog', { name: 'Transmitir a tela' })
  await escolha.getByRole('radio').first().waitFor()
  await escolha.getByLabel('Qualidade da sua tela').selectOption('720p')
  await foto('escolher-tela')
  await botao(escolha, 'Transmitir').click()
  await botao(sala, 'Parar de transmitir').waitFor()
  await esperar('a tela chegar do outro lado', async () => (await estudio.pedir('recebido')).quadros > 3)
  // A pessoa vê o que transmite, para quem vai e com que qualidade.
  const previa = sala.getByLabel('Sua tela', { exact: true })
  await esperar('a prévia aparecer', () => previa.evaluate((v) => v.videoWidth > 2))
  await sala.getByRole('list', { name: 'Quem está vendo' }).getByText(/Caio\d+p, \d+ FPS, /).waitFor()
  await foto('transmitindo')
  // Em uma máquina lenta, o vídeo encolhe sozinho, e aí a pessoa precisa ver o motivo.
  const segurando = sala.getByText(/^(A internet|Este aparelho) está segurando a qualidade\.$/)
  const chegaCom = (altura) => async () => {
    const chegou = (await estudio.pedir('recebido')).altura
    return chegou === altura || (chegou > 0 && chegou < altura && (await segurando.isVisible()))
  }
  await esperar('a tela chegar com a qualidade escolhida', chegaCom(720))
  await sala.getByLabel('Qualidade da sua tela').selectOption('480p')
  await esperar('a mudança valer no meio da transmissão', chegaCom(480))
  await sala.getByLabel('Qualidade da sua tela').selectOption('720p')
  await esperar('a qualidade voltar a subir', chegaCom(720))
  await estudio.pedir('pedirQualidade', { altura: 360, quadros: 15 })
  await esperar('valer o pedido de quem assiste', chegaCom(360))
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
  await botao(sala, 'Parar de transmitir').click()
  await botao(sala, 'Transmitir a tela').waitFor()

  // A câmera vai no lugar da tela, e a troca de aparelho vale no meio da chamada.
  const quadros = (await estudio.pedir('recebido')).quadros
  await botao(sala, 'Ligar a câmera').click()
  await sala.getByLabel('Sua câmera').waitFor()
  await esperar('a câmera chegar do outro lado', async () => (await estudio.pedir('recebido')).quadros > quadros + 3)
  await foto('com-camera')
  if (!somDeVerdade) {
    await botao(pagina, 'Configurações').click()
    await microfones.selectOption('Fake Audio Input 1')
    await pagina.getByLabel('Saída de som').selectOption('Fake Audio Output 1')
    await pagina.getByLabel('Câmera', { exact: true }).selectOption('')
    await painel.getByRole('button', { name: /Sala da galera/ }).click()
    const trocado = await estudio.pedir('recebido')
    await esperar('a voz e a câmera continuarem', async () => {
      const agora = await estudio.pedir('recebido')
      return agora.som > trocado.som && agora.quadros > trocado.quadros + 3
    })
  }
  await botao(sala, 'Desligar a câmera').click()
  await botao(sala, 'Ligar a câmera').waitFor()

  // Sem microfone, nada é dito.
  await botao(painel, 'Microfone').click()
  await sala.locator('li').filter({ hasText: 'Ana' }).getByText('Microfone desligado').waitFor()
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
  await botao(sala, 'Sair').click()
  await botao(sala, 'Entrar na sala').waitFor()
  await solta.waitFor({ state: 'hidden' })

  // A Bia liga, e a Ana atende.
  await app.evaluate(({ BrowserWindow }) => {
    const bia = { id: 'bia', nome: 'Bia', avatar: null, mudo: false, surdo: false, tela: false, entrou: 5, eu: false }
    for (const janela of BrowserWindow.getAllWindows()) {
      janela.webContents.send('voz:mudou', { disponivel: true, chamadas: [{ amigo: 'bia', pessoas: [bia] }] })
    }
  })
  await pagina.getByRole('alertdialog', { name: 'Bia está ligando' }).waitFor()
  await foto('chamada-recebida')
  await botao(pagina, 'Atender').click()
  // A voz, a transmissão e o chat ficam em áreas separadas.
  const comBia = pagina.getByRole('region', { name: 'Bia', exact: true })
  const area = (nome) => comBia.getByRole('region', { name: nome, exact: true })
  await botao(area('Voz'), 'Sair').waitFor()
  await area('Voz').getByText('2 pessoas').waitFor()
  await area('Chat de texto').getByRole('heading', { name: 'Chat de texto' }).waitFor()
  await foto('chamada-com-amigo')
  await botao(area('Transmissão'), 'Assistir').click()
  await area('Transmissão').getByText(/^360p, \d+ FPS, /).waitFor()
  await foto('chamada-com-amigo-e-tela')
  // Em uma janela larga, o chat fica ao lado do vídeo.
  await pagina.setViewportSize({ width: 1920, height: 1000 })
  const [video1, chat1] = [await area('Transmissão').boundingBox(), await area('Chat de texto').boundingBox()]
  assert.ok(chat1.x >= video1.x + video1.width)
  await foto('chamada-com-amigo-e-tela-larga')
  await botao(area('Chat de texto'), 'Esconder o chat').click()
  await area('Chat de texto').getByRole('textbox').waitFor({ state: 'detached' })
  await botao(area('Chat de texto'), 'Mostrar o chat').click()
  await pagina.setViewportSize({ width: 1440, height: 860 })
  assert.ok((await area('Chat de texto').boundingBox()).height >= 200, 'o chat não pode sumir embaixo do vídeo')
  // Na tela da chamada, os controles não se repetem embaixo.
  assert.equal(await solta.isVisible(), false)
  await botao(area('Voz'), 'Sair').click()
  await area('Voz').waitFor({ state: 'detached' })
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
