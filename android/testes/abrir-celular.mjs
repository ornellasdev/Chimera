// Abre o APK de teste em um Android ligado ao adb e confere a parte nativa.
// Uso: ANDROID_HOME=… node testes/abrir-celular.mjs caminho/do/app-debug.apk
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const APK = process.argv[2]
const SDK = process.env.ANDROID_HOME
const PACOTE = 'br.com.ornsoft.kymera'
const PORTA_SERVIDOR = 8443
const PORTA_WEBVIEW = 9333
const ESPERA_MS = Number(process.env.KYMERA_ESPERA_MS ?? 60_000)

const rodar = (programa, ...opcoes) => execFileSync(programa, opcoes, { encoding: 'utf8' }).trim()
const adb = (...opcoes) => rodar(join(SDK, 'platform-tools/adb'), ...opcoes)
const dormir = (ms) => new Promise((pronto) => setTimeout(pronto, ms))

async function ate(oQue, acao) {
  const fim = Date.now() + ESPERA_MS
  let ultimo
  while (Date.now() < fim) {
    try {
      const valor = await acao()
      if (valor) return valor
    } catch (erro) {
      ultimo = erro
    }
    await dormir(1000)
  }
  console.error(adb('logcat', '-d', '-t', '200'))
  throw new Error(`Não aconteceu: ${oQue}`, { cause: ultimo })
}

const maisNova = (pasta) => join(SDK, pasta, readdirSync(join(SDK, pasta)).sort().at(-1))

function montarJogo() {
  const pasta = mkdtempSync(join(tmpdir(), 'jogo-'))
  const apk = join(pasta, 'jogo.apk')
  const chave = join(pasta, 'chave.jks')
  const ferramentas = maisNova('build-tools')
  const manifesto = new URL('./jogo/AndroidManifest.xml', import.meta.url).pathname
  rodar(join(ferramentas, 'aapt2'), 'link', '-o', apk, '--manifest', manifesto, '-I', join(maisNova('platforms'), 'android.jar'))
  rodar('keytool', '-genkeypair', '-keystore', chave, '-storepass', 'exemplo', '-keyalg', 'RSA', '-alias', 'a', '-dname', 'CN=a')
  rodar(join(ferramentas, 'apksigner'), 'sign', '--ks', chave, '--ks-pass', 'pass:exemplo', apk)
  return apk
}

/** Roda um código dentro das telas do Kymera. */
async function naTela(codigo) {
  const processo = adb('shell', 'pidof', PACOTE)
  adb('forward', `tcp:${PORTA_WEBVIEW}`, `localabstract:webview_devtools_remote_${processo}`)
  const [pagina] = await (await fetch(`http://127.0.0.1:${PORTA_WEBVIEW}/json`)).json()
  const canal = new WebSocket(pagina.webSocketDebuggerUrl)
  try {
    await new Promise((pronto, falhou) => {
      canal.onopen = pronto
      canal.onerror = () => falhou(new Error('A tela não respondeu'))
    })
    const resposta = new Promise((pronto) => (canal.onmessage = ({ data }) => pronto(JSON.parse(data))))
    const params = { expression: `(async () => { ${codigo} })()`, awaitPromise: true, returnByValue: true, userGesture: true }
    canal.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params }))
    const { result } = await resposta
    assert.equal(result.exceptionDetails, undefined, JSON.stringify(result.exceptionDetails))
    return result.result.value
  } finally {
    canal.close()
  }
}

const abrir = (pacote, tela) => adb('shell', 'am', 'start', '-W', '-n', `${pacote}/${tela}`)

// O serviço só fala por HTTPS. Aqui basta saber que ele tentou falar.
let avisos = 0
const servidor = createServer((conexao) => {
  avisos++
  conexao.on('error', () => {})
  conexao.destroy()
}).listen(PORTA_SERVIDOR)

try {
  adb('logcat', '-c')
  adb('install', '-r', APK)
  const jogo = montarJogo()
  adb('install', '-r', jogo)
  adb('reverse', `tcp:${PORTA_SERVIDOR}`, `tcp:${PORTA_SERVIDOR}`)

  abrir(PACOTE, '.MainActivity')
  // O Android simulado está em inglês. Quem acabou de instalar começa no idioma do celular.
  await ate('a tela de entrada em inglês', () => naTela(`return document.body.innerText.includes('Sign in with Steam')`))
  console.log('abre: certo')

  // Daqui em diante o Kymera fica em português com o celular em inglês, e os avisos seguem o Kymera.
  await naTela(`[...document.querySelectorAll('button')].find((botao) => botao.innerText === 'Português (Brasil)').click()`)
  await ate('a tela de entrada em português', () => naTela(`return document.body.innerText.includes('Entrar com a Steam')`))
  console.log('idioma: certo')

  const lida = await naTela(`
    const { Celular } = Capacitor.Plugins
    await Celular.gravarSessao({ sessao: 'sessao-de-teste' })
    return (await Celular.lerSessao()).sessao`)
  assert.equal(lida, 'sessao-de-teste')
  // O Android grava o arquivo pouco depois.
  const guardada = await ate('a sessão no disco', () => adb('shell', 'run-as', PACOTE, 'cat', 'shared_prefs/conta.xml'))
  assert.ok(!guardada.includes('sessao-de-teste'), 'a sessão está sem cifra')
  console.log('sessão cifrada: certo')

  const listar = () => naTela('return (await Capacitor.Plugins.Celular.listarJogos()).jogos')
  assert.deepEqual(await listar(), [], 'mostrou um jogo que não veio da Play Store')
  adb('uninstall', 'exemplo.jogo')
  adb('install', '-i', 'com.android.vending', jogo)
  const [vila] = await listar()
  assert.equal(vila?.nome, 'Vila')
  assert.match(vila.icone, /^data:image\/png;base64,/)
  console.log('jogos da Play Store: certo')

  assert.equal(await naTela('return (await Capacitor.Plugins.Celular.verJogoAberto()).permitido'), false)
  adb('shell', 'appops', 'set', PACOTE, 'GET_USAGE_STATS', 'allow')
  await naTela(`await Capacitor.Plugins.Celular.ligarJogoAberto({ servidor: 'https://127.0.0.1:${PORTA_SERVIDOR}' })`)
  const servico = () => adb('shell', 'dumpsys', 'activity', 'services', PACOTE).includes('isForeground=true')
  await ate('o serviço do jogo aberto', servico)

  adb('shell', 'am', 'start', '-W', '-a', 'android.settings.SETTINGS')
  await dormir(25_000)
  assert.equal(avisos, 0, 'avisou sobre um aplicativo que não é jogo')
  abrir(PACOTE, '.MainActivity')
  await naTela(`await Capacitor.Plugins.Celular.abrirJogo({ pacote: 'exemplo.jogo' })`)
  await ate('o aviso do jogo', () => avisos > 0)
  console.log('jogo aberto: certo')

  abrir(PACOTE, '.MainActivity')
  await naTela('await Capacitor.Plugins.Celular.desligarJogoAberto()')
  await ate('o fim do serviço', () => !servico())
  console.log('desligar: certo')

  // O teste faz o papel do Spotify.
  const spotify = (acao, ...dados) => adb('shell', 'am', 'broadcast', '-a', `com.spotify.music.${acao}`, ...dados)
  const verMusica = () => naTela('return await Capacitor.Plugins.Celular.verMusica()')
  avisos = 0
  await naTela(`await Capacitor.Plugins.Celular.ligarMusica({ servidor: 'https://127.0.0.1:${PORTA_SERVIDOR}' })`)
  await ate('o serviço da música', servico)
  assert.equal((await verMusica()).ouviu, false)
  spotify('metadatachanged', '--es', 'id', 'spotify:track:4uLU6hMCjMI75M1A2tKUQC', '--es', 'track', 'Mare', '--es', 'artist', 'Farois', '--ei', 'length', '200000')
  await ate('a música', async () => (await verMusica()).tocando?.nome === 'Mare')
  await ate('o aviso da música', () => avisos > 0)
  spotify('playbackstatechanged', '--ez', 'playing', 'false', '--ei', 'playbackPosition', '9000')
  await ate('a pausa', async () => (await verMusica()).tocando === null)
  await naTela('await Capacitor.Plugins.Celular.desligarMusica()')
  await ate('o fim do serviço da música', () => !servico())
  console.log('música: certo')

  adb('shell', 'pm', 'grant', PACOTE, 'android.permission.POST_NOTIFICATIONS')
  adb('shell', 'input', 'keyevent', 'KEYCODE_HOME')
  // Um código que só existe no APK de teste mostra uma conversa como se ela viesse do servidor.
  const avisar = (id) => {
    const resposta = adb('shell', 'am', 'instrument', '-w', '-e', 'id', String(id), `${PACOTE}/.TesteDeAvisos`)
    if (/INSTRUMENTATION_CODE: -1/.test(resposta)) return
    throw new Error(`O aviso ${id} não terminou: ${resposta}\n${adb('logcat', '-d', '-b', 'crash')}\n${adb('logcat', '-d', '-t', '400')}`)
  }
  const notificacoes = () => adb('shell', 'dumpsys', 'notification', '--noredact').split('\n').filter((l) => l.includes('android.title=')).join()
  const mensagem = () => /Bia(?! ligando)/.test(notificacoes())
  avisar(5)
  await ate('a notificação da Bia', () => mensagem())
  await ate('a ligação da Bia', () => notificacoes().includes('Bia ligando'))
  await ate('o pedido de amizade', () => notificacoes().includes('Pedido de amizade'))
  // Abrir o Kymera tira a notificação, e a mesma mensagem não volta.
  abrir(PACOTE, '.MainActivity')
  await ate('o fim da notificação', () => !/Bia|Pedido de amizade/.test(notificacoes()))
  adb('shell', 'input', 'keyevent', 'KEYCODE_HOME')
  avisar(5)
  await dormir(2_000)
  assert.ok(!mensagem(), 'repetiu uma mensagem já mostrada')
  assert.ok(!notificacoes().includes('Pedido de amizade'), 'repetiu um pedido já mostrado')
  // Evita iniciar o processo do app a frio dentro da instrumentação, cujo prazo é curto.
  abrir(PACOTE, '.MainActivity')
  await ate('a tela de entrada', () => naTela(`return document.body.innerText.includes('Entrar com a Steam')`))
  adb('shell', 'input', 'keyevent', 'KEYCODE_HOME')
  avisar(6)
  await ate('a segunda notificação', mensagem)
  abrir(PACOTE, '.MainActivity')
  await ate('a tela de entrada', () => naTela(`return document.body.innerText.includes('Entrar com a Steam')`))
  console.log('notificação: certo')

  // Uma chamada segura o Kymera em segundo plano, e a tela transmitida chega às telas dele.
  for (const permissao of ['RECORD_AUDIO', 'BLUETOOTH_CONNECT']) {
    adb('shell', 'pm', 'grant', PACOTE, `android.permission.${permissao}`)
  }
  adb('shell', 'appops', 'set', PACOTE, 'PROJECT_MEDIA', 'allow')
  await naTela(`await Capacitor.Plugins.Celular.comecarChamada({ sala: 'Sala da galera' })`)
  const chamada = () => adb('shell', 'dumpsys', 'activity', 'services', `${PACOTE}/.ChamadaService`).includes('isForeground=true')
  await ate('o serviço da chamada', chamada)
  assert.equal(await naTela('return typeof window.telaDoCelular'), 'object')
  assert.equal(await naTela('return typeof (await Capacitor.Plugins.Celular.verSilencioso()).silencioso'), 'boolean')
  await naTela(`
    window.pacotes = []
    window.telaDoCelular.onmessage = ({ data }) => window.pacotes.push(new Uint8Array(data)[0])
    if (!(await Capacitor.Plugins.Celular.capturarTela()).aceitou) throw new Error('recusou a tela')
    window.telaDoCelular.postMessage('comecar')`)
  adb('shell', 'input', 'keyevent', 'KEYCODE_HOME')
  await ate('uma imagem inteira da tela', () => naTela('return window.pacotes.includes(1)'))
  const chegaram = () => naTela('return window.pacotes.length')
  const antesDoFundo = await chegaram()
  await ate('as imagens em segundo plano', async () => (await chegaram()) > antesDoFundo + 10)
  await naTela('await Capacitor.Plugins.Celular.pararTela()')
  assert.ok(chamada(), 'parar a tela terminou a chamada')
  await naTela('await Capacitor.Plugins.Celular.terminarChamada()')
  await ate('o fim da chamada', () => !chamada())
  console.log('chamada e tela: certo')
  abrir(PACOTE, '.MainActivity')

  // Uma transmissão ocupa a tela toda. O gesto de voltar sai dela sem sair do Kymera.
  await ate('a tela cheia', () => naTela('await document.body.requestFullscreen(); return document.fullscreenElement === document.body'))
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
  await ate('o fim da tela cheia', () => naTela('return document.fullscreenElement === null'))
  // O Kymera encolhe para uma janela por cima dos outros aplicativos. O sistema avisa a saída dela antes de terminar
  // a troca, e o relatório ainda guarda a configuração antiga, por isso vale o modo da tarefa, e com espera.
  const pequena = () => adb('shell', 'dumpsys', 'activity', 'activities').includes(' mode=pinned')
  assert.ok(!pequena(), 'já havia uma janela pequena')
  await naTela(`
    window.fechou = false
    window.larguraInteira = innerWidth
    await Capacitor.Plugins.Celular.addListener('janelinhaFechou', () => (window.fechou = true))
    await Capacitor.Plugins.Celular.abrirJanelinha({ largura: 1280, altura: 720 })`)
  await ate('a janela pequena', async () => pequena() && (await naTela('return innerWidth < larguraInteira')))
  abrir(PACOTE, '.MainActivity')
  await ate('o aviso da saída da janela pequena', () => naTela('return window.fechou'))
  await ate('o Kymera inteiro de novo', async () => !pequena() && (await naTela('return innerWidth === larguraInteira')))
  console.log('tela cheia e janela pequena: certo')

  // O mesmo APK serve de atualização, porque tem a mesma assinatura.
  const instaladoEm = () => adb('shell', 'dumpsys', 'package', PACOTE).match(/lastUpdateTime=(.*)/)[1]
  const antes = instaladoEm()
  adb('push', APK, '/data/local/tmp/kymera.apk')
  adb('shell', 'run-as', PACOTE, 'cp', '/data/local/tmp/kymera.apk', 'cache/atualizacao.apk')
  adb('shell', 'appops', 'set', PACOTE, 'REQUEST_INSTALL_PACKAGES', 'allow')
  await naTela(`
    if (!(await Capacitor.Plugins.Celular.podeInstalar()).pode) throw new Error('sem permissão')
    void Capacitor.Plugins.Celular.instalarVersao()`)
  await ate('a confirmação da atualização', () => {
    adb('shell', 'uiautomator', 'dump', '/sdcard/tela.xml')
    const botao = adb('shell', 'cat', '/sdcard/tela.xml').match(/text="(?:Update|Install)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/i)
    if (!botao) return false
    const [x1, y1, x2, y2] = botao.slice(1).map(Number)
    adb('shell', 'input', 'tap', String((x1 + x2) / 2), String((y1 + y2) / 2))
    return true
  })
  await ate('a atualização', () => instaladoEm() !== antes)
  console.log('atualizar: certo')

  const quedas = adb('logcat', '-d', '-b', 'crash')
  assert.ok(!quedas.includes(PACOTE), `o Kymera fechou sozinho:\n${quedas}`)
} finally {
  servidor.close()
}
