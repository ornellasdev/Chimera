import { join } from 'node:path'
import { app, BrowserWindow, Menu, protocol, screen, session, type MediaAccessPermissionRequest } from 'electron'
import { ACOES_DA_TELA, CANAIS, PROTOCOLO_CAPA, type InfoApp } from '../compartilhado/api'
import { convitesNoTexto } from '../compartilhado/convite'
import { partidasNoTexto } from '../compartilhado/partida'
import { registrarAtualizacao } from './atualizacao-ipc'
import { atender } from './canais'
import { limparAmbiente } from './comando'
import { apagarListaDeTorrents, NOMES_ANTIGOS, trazerDadosAntigos } from './dados-antigos'
import { carregarIdioma, comIdioma, mudarIdioma } from './idioma'
import { guardarPrincipal } from './janela-principal'
import { registrarJogos } from './jogos-ipc'
import { gravarJanela, lerJanela, TAMANHO_MINIMO } from './janela-salva'
import { descreverFerramentas, procurarFerramentas } from './linux'
import { ehProcessoDoOverlay, rodarProcessoDoOverlay } from './overlay/processo'
import { Tela } from './tela'

let janela: BrowserWindow | null = null
/** Abre a partida de um link. Só existe depois de o aplicativo começar. */
let abrirPartida: ((codigo: string) => void) | null = null
/** O link de convite que abriu o Kymera. Espera a pessoa entrar na conta. */
let convite: string | null = null

/** O sistema entrega `kymera://convite/…` como um argumento do programa. */
const lerArgumentos = (argumentos: string[], ler = convitesNoTexto) =>
  argumentos.filter((a) => a.toLowerCase().startsWith('kymera://')).flatMap((a) => ler(a))[0] ?? null

protocol.registerSchemesAsPrivileged([
  { scheme: PROTOCOLO_CAPA, privileges: { standard: true, secure: true, stream: true } }
])

function criarJanela(aoFecharJanela: () => void): void {
  const arquivo = join(app.getPath('userData'), 'janela.json')
  const { maximizada, ...limites } = lerJanela(
    arquivo,
    screen.getAllDisplays().map((t) => t.workArea)
  )

  janela = new BrowserWindow({
    ...limites,
    minWidth: TAMANHO_MINIMO.width,
    minHeight: TAMANHO_MINIMO.height,
    show: false,
    backgroundColor: '#0c0e13',
    title: 'Kymera Launcher',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // O corretor baixaria dicionários de um servidor do Google.
      spellcheck: false
    }
  })

  guardarPrincipal(janela)

  janela.once('ready-to-show', () => {
    if (maximizada) janela?.maximize()
    janela?.show()
  })
  janela.on('close', () => {
    if (!janela) return
    gravarJanela(arquivo, { ...janela.getNormalBounds(), maximizada: janela.isMaximized() })
  })
  janela.on('closed', () => {
    janela = null
    guardarPrincipal(null)
    aoFecharJanela()
  })

  // A interface nunca abre outras janelas nem sai do próprio aplicativo.
  janela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  janela.webContents.on('will-navigate', (evento) => evento.preventDefault())

  abrirInterface(janela)
}

/** Também recarrega a que está aberta, quando o idioma muda. */
function abrirInterface(janela: BrowserWindow): void {
  const enderecoDev = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && enderecoDev) void janela.loadURL(`${enderecoDev}?${comIdioma()}`)
  else void janela.loadFile(join(__dirname, '../renderer/index.html'), { search: comIdioma() })
}

function infoApp(): InfoApp {
  const sistemas: Partial<Record<NodeJS.Platform, InfoApp['sistema']>> = {
    win32: 'windows',
    linux: 'linux'
  }
  return {
    versao: app.getVersion(),
    sistema: sistemas[process.platform] ?? 'outro',
    ...(process.platform === 'linux' && {
      linux: descreverFerramentas(procurarFerramentas(limparAmbiente(process.env)))
    })
  }
}

if (ehProcessoDoOverlay()) {
  void rodarProcessoDoOverlay()
} else if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  convite = lerArgumentos(process.argv)
  // No Linux, quem registra os links é o pacote instalado.
  if (app.isPackaged && process.platform === 'win32') app.setAsDefaultProtocolClient('kymera')
  app.on('second-instance', (_, argumentos) => {
    // Para quem prefere criar o atalho no próprio sistema.
    if (argumentos.includes('--overlay')) return alternarOverlay()
    convite = lerArgumentos(argumentos) ?? convite
    const partida = lerArgumentos(argumentos, partidasNoTexto)
    if (partida) abrirPartida?.(partida)
    if (!janela) return
    if (convite) janela.webContents.send(CANAIS.conviteChegou)
    if (janela.isMinimized()) janela.restore()
    janela.focus()
  })

  let alternarOverlay = () => {}

  void app.whenReady().then(() => {
    if (app.isPackaged) Menu.setApplicationMenu(null)
    const tela = new Tela(() => janela)
    atender(CANAIS.tela, (_, pedida: unknown, ...dados: unknown[]) => {
      const acao = ACOES_DA_TELA.find((a) => a === pedida)
      if (!acao) throw new Error('Ação desconhecida.')
      return (tela[acao] as (...dados: unknown[]) => unknown).apply(tela, dados)
    })
    // Das permissões do navegador, a interface só usa o microfone, a câmera e a tela, nas chamadas.
    session.defaultSession.setPermissionRequestHandler((_, permissao, responder, pedido) => {
      const tipos = (pedido as MediaAccessPermissionRequest).mediaTypes ?? []
      responder(
        permissao === 'fullscreen' ||
          (permissao === 'media' && tipos.length > 0 && tipos.every((tipo) => tipo === 'audio' || tipo === 'video')) ||
          (permissao === 'display-capture' && tela.esperando())
      )
    })
    if (!app.commandLine.hasSwitch('user-data-dir')) {
      const antigas = NOMES_ANTIGOS.map((nome) => join(app.getPath('appData'), nome))
      trazerDadosAntigos(antigas, app.getPath('userData'))
    }
    apagarListaDeTorrents(app.getPath('userData'))
    carregarIdioma(
      app.getPath('userData'),
      app.commandLine.getSwitchValue('lang') || (app.getPreferredSystemLanguages()[0] ?? app.getLocale())
    )
    atender(CANAIS.infoApp, infoApp)
    atender(CANAIS.pegarConvite, () => {
      const chegou = convite
      convite = null
      return chegou
    })
    atender(CANAIS.telaCheia, () => janela?.setFullScreen(!janela.isFullScreen()))
    const jogos = registrarJogos()
    abrirPartida = jogos.abrirPartida
    const partida = lerArgumentos(process.argv, partidasNoTexto)
    if (partida) abrirPartida(partida)
    atender(CANAIS.mudarIdioma, (_, novo: unknown) => {
      if (!mudarIdioma(app.getPath('userData'), novo)) return
      void tela.desligarSom()
      jogos.idiomaMudou()
      if (janela) abrirInterface(janela)
    })
    alternarOverlay = () => jogos.overlay.alternar()
    registrarAtualizacao(jogos.algumAberto)
    app.on('window-all-closed', () => void jogos.despedir().finally(() => app.quit()))
    // Sem isto, as janelas do overlay manteriam o Kymera aberto.
    criarJanela(() => jogos.overlay.desligar())
  })
}
