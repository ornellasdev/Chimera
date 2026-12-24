import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, Menu, protocol, screen, session } from 'electron'
import { CANAIS, PROTOCOLO_CAPA, type InfoApp } from '../compartilhado/api'
import { registrarAtualizacao } from './atualizacao-ipc'
import { limparAmbiente } from './comando'
import { NOMES_ANTIGOS, trazerDadosAntigos } from './dados-antigos'
import { registrarJogos } from './jogos-ipc'
import { gravarJanela, lerJanela, TAMANHO_MINIMO } from './janela-salva'
import { descreverFerramentas, procurarFerramentas } from './linux'

let janela: BrowserWindow | null = null

protocol.registerSchemesAsPrivileged([
  { scheme: PROTOCOLO_CAPA, privileges: { standard: true, secure: true } }
])

function criarJanela(): void {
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
  })

  // A interface nunca abre outras janelas nem sai do próprio aplicativo.
  janela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  janela.webContents.on('will-navigate', (evento) => evento.preventDefault())

  const enderecoDev = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && enderecoDev) void janela.loadURL(enderecoDev)
  else void janela.loadFile(join(__dirname, '../renderer/index.html'))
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

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!janela) return
    if (janela.isMinimized()) janela.restore()
    janela.focus()
  })

  void app.whenReady().then(() => {
    if (app.isPackaged) Menu.setApplicationMenu(null)
    session.defaultSession.setPermissionRequestHandler((_, __, responder) => responder(false))
    if (!app.commandLine.hasSwitch('user-data-dir')) {
      const antigas = NOMES_ANTIGOS.map((nome) => join(app.getPath('appData'), nome))
      trazerDadosAntigos(antigas, app.getPath('userData'))
    }
    ipcMain.handle(CANAIS.infoApp, infoApp)
    ipcMain.handle(CANAIS.telaCheia, () => janela?.setFullScreen(!janela.isFullScreen()))
    const jogos = registrarJogos()
    registrarAtualizacao(jogos.algumAberto)
    app.on('window-all-closed', () => void jogos.despedir().finally(() => app.quit()))
    criarJanela()
  })
}
