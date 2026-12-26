import { join } from 'node:path'
import { app, BrowserWindow, globalShortcut, ipcMain, screen, type IpcMainEvent } from 'electron'
import { comIdioma } from '../idioma'
import { pecasNaTela, type EstadoDoOverlay, type JanelaDoOverlay, type PedidoDoOverlay, type SinalDoVideo } from '../../compartilhado/overlay'

export const CANAIS_DA_PAGINA = { estado: 'overlay:estado', sinal: 'overlay:sinal', pedido: 'overlay:pedido' } as const

export interface AvisosDasJanelas {
  aoPedir(janela: JanelaDoOverlay, pedido: PedidoDoOverlay): void
  aoAbrir(aberto: boolean): void
  aoRegistrar(livre: boolean): void
}

/** Quem mostra as janelas: o próprio Kymera ou, no Wayland, um processo só para elas. */
export interface Anfitriao {
  mostrar(estado: EstadoDoOverlay): void
  alternar(aberto?: boolean): void
  sinalizar(janela: JanelaDoOverlay, sinal: SinalDoVideo): void
  fechar(): void
}

/** As janelas por cima do jogo. Nada entra no processo dele: são janelas comuns, transparentes. */
export class Janelas implements Anfitriao {
  private readonly fixo = this.criar('fixo')
  private painel: BrowserWindow | null = null
  private estado: EstadoDoOverlay | null = null
  private atalho: string | null = null
  private aberto = false
  private fechado = false

  constructor(private readonly avisos: AvisosDasJanelas) {
    ipcMain.on(CANAIS_DA_PAGINA.pedido, this.receber)
  }

  mostrar(estado: EstadoDoOverlay): void {
    this.estado = estado
    if (estado.atalho !== this.atalho) this.registrar(estado.atalho)
    if (!this.fixo.isDestroyed()) this.fixo.webContents.send(CANAIS_DA_PAGINA.estado, estado)
    if (this.painel && !this.painel.isDestroyed()) this.painel.webContents.send(CANAIS_DA_PAGINA.estado, estado)
    this.mostrarFixo()
  }

  alternar(aberto = !this.aberto): void {
    if (this.fechado || aberto === this.aberto) return
    this.aberto = aberto
    if (aberto) {
      const painel = this.painel && !this.painel.isDestroyed() ? this.painel : (this.painel = this.criar('painel'))
      this.levarAoJogo()
      painel.show()
      painel.focus()
    } else if (this.painel && !this.painel.isDestroyed()) this.painel.hide()
    this.mostrarFixo()
    this.avisos.aoAbrir(aberto)
  }

  sinalizar(janela: JanelaDoOverlay, sinal: SinalDoVideo): void {
    const alvo = this[janela]
    if (alvo && !alvo.isDestroyed()) alvo.webContents.send(CANAIS_DA_PAGINA.sinal, sinal)
  }

  fechar(): void {
    if (this.fechado) return
    this.fechado = true
    ipcMain.off(CANAIS_DA_PAGINA.pedido, this.receber)
    if (this.atalho) globalShortcut.unregister(this.atalho)
    for (const janela of [this.fixo, this.painel]) if (janela && !janela.isDestroyed()) janela.destroy()
  }

  private readonly receber = (evento: IpcMainEvent, pedido: PedidoDoOverlay) => {
    const janela = (['fixo', 'painel'] as const).find((j) => {
      const alvo = this[j]
      return alvo && !alvo.isDestroyed() && alvo.webContents === evento.sender
    })
    if (!janela) return
    if (pedido.tipo === 'fechar') this.alternar(false)
    else if (pedido.tipo === 'pronto') this.estado && evento.sender.send(CANAIS_DA_PAGINA.estado, this.estado)
    else this.avisos.aoPedir(janela, pedido)
  }

  private registrar(atalho: string): void {
    if (this.atalho) globalShortcut.unregister(this.atalho)
    this.atalho = atalho
    this.avisos.aoRegistrar(globalShortcut.register(atalho, () => this.alternar()))
  }

  private mostrarFixo(): void {
    if (this.fechado || this.fixo.isDestroyed()) return
    const { estado } = this
    const temAlgo = estado !== null && (pecasNaTela(estado).length > 0 || estado.avisos.some((a) => a.recente))
    const mostrar = temAlgo && !this.aberto
    if (mostrar === this.fixo.isVisible()) return
    if (!mostrar) return this.fixo.hide()
    this.levarAoJogo()
    this.fixo.showInactive()
  }

  /** Com mais de um monitor, o overlay vai para onde o ponteiro está. */
  private levarAoJogo(): void {
    const { bounds } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    for (const janela of [this.fixo, this.painel]) if (janela && !janela.isDestroyed()) janela.setBounds(bounds)
  }

  private criar(nome: JanelaDoOverlay): BrowserWindow {
    const fixo = nome === 'fixo'
    const janela = new BrowserWindow({
      ...screen.getPrimaryDisplay().bounds,
      show: false,
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      // No X11 e no XWayland, a janela que não recebe foco fica acima da que está em tela cheia.
      focusable: !fixo,
      title: 'Kymera Overlay',
      webPreferences: {
        preload: join(__dirname, '../preload/overlay.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: false
      }
    })
    janela.setAlwaysOnTop(true, 'screen-saver')
    if (fixo) janela.setIgnoreMouseEvents(true)
    // Quem troca de janela com o painel aberto volta a ver só o que está fixado.
    else janela.on('blur', () => this.alternar(false))
    janela.on('closed', () => {
      if (this[nome] !== janela || this.fechado) return
      if (nome === 'painel') {
        this.painel = null
        if (this.aberto) {
          this.aberto = false
          this.mostrarFixo()
          this.avisos.aoAbrir(false)
        }
      }
    })
    janela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    janela.webContents.on('will-navigate', (evento) => evento.preventDefault())
    const enderecoDev = process.env.ELECTRON_RENDERER_URL
    if (!app.isPackaged && enderecoDev) void janela.loadURL(`${enderecoDev}/overlay.html?${comIdioma()}#${nome}`)
    else void janela.loadFile(join(__dirname, '../renderer/overlay.html'), { hash: nome, search: comIdioma() })
    return janela
  }
}
