import type { JanelaDoOverlay, SinalDoVideo } from '../../../compartilhado/overlay'

/** O vídeo não sai do computador, mas é codificado de novo, então fica leve para não tirar desempenho do jogo. */
const LIMITES: Record<JanelaDoOverlay, { altura: number; maxBitrate: number; maxFramerate: number }> = {
  fixo: { altura: 360, maxBitrate: 1_500_000, maxFramerate: 30 },
  painel: { altura: 720, maxBitrate: 4_000_000, maxFramerate: 30 }
}

/** Espera os caminhos de rede, para tudo ir em um sinal só. */
export function caminhosProntos(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise((pronto) => {
    setTimeout(pronto, 2_000)
    pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && pronto())
  })
}

/** Repassa ao overlay as telas que a pessoa está vendo. As janelas dele podem estar em outro processo. */
export class Espelho {
  private readonly conexoes = new Map<JanelaDoOverlay, { pc: RTCPeerConnection; vez: string; pessoa: string }>()

  constructor(
    private readonly tela: (pessoa: string) => MediaStream | null,
    private readonly sinalizar: (janela: JanelaDoOverlay, sinal: SinalDoVideo) => void
  ) {}

  async receber(janela: JanelaDoOverlay, sinal: SinalDoVideo): Promise<void> {
    const atual = this.conexoes.get(janela)
    try {
      if (sinal.tipo === 'pedir') await this.enviar(janela, sinal.pessoa, sinal.vez)
      else if (atual?.vez !== sinal.vez) return
      else if (sinal.tipo === 'largar') this.soltar(janela)
      else if (sinal.tipo === 'resposta') await atual.pc.setRemoteDescription({ type: 'answer', sdp: sinal.sdp })
    } catch (erro) {
      console.error('Vídeo do overlay:', erro)
    }
  }

  /** A imagem de alguém mudou: quem voltou a transmitir tem outra trilha. */
  async atualizar(): Promise<void> {
    for (const { pc, pessoa } of this.conexoes.values()) {
      const [envio] = pc.getSenders()
      const trilha = this.tela(pessoa)?.getVideoTracks()[0] ?? null
      if (envio && envio.track !== trilha) await envio.replaceTrack(trilha).catch(() => {})
    }
  }

  fechar(): void {
    for (const janela of [...this.conexoes.keys()]) this.soltar(janela)
  }

  private async enviar(janela: JanelaDoOverlay, pessoa: string, vez: string): Promise<void> {
    this.soltar(janela)
    const pc = new RTCPeerConnection()
    this.conexoes.set(janela, { pc, vez, pessoa })
    const trilha = this.tela(pessoa)?.getVideoTracks()[0]
    const { altura, ...limite } = LIMITES[janela]
    const original = trilha?.getSettings().height
    pc.addTransceiver(trilha ?? 'video', {
      direction: 'sendonly',
      sendEncodings: [{ ...limite, scaleResolutionDownBy: Math.max(1, (original ?? altura) / altura) }]
    })
    await pc.setLocalDescription()
    await caminhosProntos(pc)
    if (this.conexoes.get(janela)?.vez !== vez) return
    this.sinalizar(janela, { tipo: 'oferta', vez, sdp: pc.localDescription!.sdp })
  }

  private soltar(janela: JanelaDoOverlay): void {
    this.conexoes.get(janela)?.pc.close()
    this.conexoes.delete(janela)
  }
}
