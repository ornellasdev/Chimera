import { app, desktopCapturer, session, type BrowserWindow } from 'electron'
import type { ApiDaTela, FonteDeTela } from '../compartilhado/api'
import { SomDaTela } from './som-da-tela'

const MINIATURA = { width: 320, height: 180 }

/** No Wayland, só o sistema mostra as telas e as janelas, e a pessoa escolhe na janela dele. */
const sistemaEscolhe = () => process.platform === 'linux' && process.env.XDG_SESSION_TYPE === 'wayland'

/** Escolhe o que capturar da tela. A captura em si é da interface, que só consegue o que a pessoa escolheu. */
export class Tela implements ApiDaTela {
  private escolha: { fonte: string | null; som: boolean } | null = null
  private readonly som = process.platform === 'linux' ? new SomDaTela() : null

  constructor(private readonly janela: () => BrowserWindow | null) {
    app.on('will-quit', () => this.som?.desligarAgora())
    session.defaultSession.setDisplayMediaRequestHandler((_, responder) => {
      const { escolha } = this
      this.escolha = null
      void this.achar(escolha?.fonte)
        .catch((erro) => {
          // Fechar a janela do sistema sem escolher também cai aqui.
          console.error('Escolher a tela:', erro)
          return undefined
        })
        .then((fonte) => {
          if (!escolha || !fonte) return responder({})
          // As vozes da chamada ficam de fora porque a interface pede `restrictOwnAudio`.
          responder({ video: fonte, ...(escolha.som && process.platform === 'win32' && { audio: 'loopback' as const }) })
        })
    })
  }

  /** Só vale logo depois de a pessoa escolher. */
  esperando(): boolean {
    return this.escolha !== null
  }

  async fontes(): Promise<FonteDeTela[] | null> {
    if (sistemaEscolhe()) return null
    // Juntos em um pedido só, às vezes o X11 devolve uma lista vazia.
    const telas = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: MINIATURA })
    const janelas = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: MINIATURA })
    const propria = this.janela()?.getMediaSourceId()
    return [...telas, ...janelas]
      .filter((f) => f.id !== propria)
      .map((f) => ({
        id: f.id,
        nome: f.name,
        tipo: f.id.startsWith('screen:') ? 'tela' : 'janela',
        imagem: f.thumbnail.isEmpty() ? null : f.thumbnail.toDataURL()
      }))
  }

  async escolher(fonte: string | null, som: boolean): Promise<void> {
    this.escolha = { fonte, som }
  }

  async ligarSom(): Promise<string | null> {
    return (await this.som?.ligar()) ?? null
  }

  async desligarSom(): Promise<void> {
    await this.som?.desligar()
  }

  private async achar(id: string | null | undefined) {
    if (id === undefined) return undefined
    const thumbnailSize = { width: 0, height: 0 }
    if (id === null) return (await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize }))[0]
    const tipo = id.startsWith('screen:') ? 'screen' : 'window'
    return (await desktopCapturer.getSources({ types: [tipo], thumbnailSize })).find((f) => f.id === id)
  }
}
