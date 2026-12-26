import { procurar, type ArquivoDeSave } from './saves/arquivos'
import type { Lugar } from './saves/lugares'

/** Tempo entre duas olhadas com um jogo aberto. Só as datas dos arquivos são vistas, então custa pouco. */
const INTERVALO_MS = 2_000
/** Depois de uma falha, para não insistir com a Steam sem internet. */
const ESPERA_APOS_FALHA_MS = 30_000

export interface SaveVigiado {
  id: string
  chave: string
  lugares: Lugar[]
}

interface Opcoes {
  /** O save mudou. Depois de uma falha aqui, o jogo é lido de novo. */
  aoMudar(save: SaveVigiado, arquivos: ArquivoDeSave[]): Promise<void>
  steamId(): string | null
  intervalo?: number
  esperaAposFalha?: number
}

/** Percebe em segundos que um jogo aberto gravou o save. */
export class VigiaDoSave {
  private vigiados: SaveVigiado[] = []
  private readonly vistos = new Map<string, string>()
  private readonly falhas = new Map<string, number>()
  private relogio: NodeJS.Timeout | null = null
  private olhando: Promise<void> | null = null
  private vez = 0

  constructor(private readonly opcoes: Opcoes) {}

  /** Troca os jogos vigiados. Com `aberto`, continua olhando até a próxima troca. */
  async vigiar(vigiados: SaveVigiado[], aberto: boolean): Promise<void> {
    this.vigiados = vigiados
    if (!aberto || vigiados.length === 0) {
      if (this.relogio) clearInterval(this.relogio)
      this.relogio = null
    } else {
      this.relogio ??= setInterval(() => void this.olhar(), this.opcoes.intervalo ?? INTERVALO_MS)
    }
    await this.olhar()
  }

  /** Outra conta precisa ler tudo de novo. */
  esquecer(): void {
    this.vez++
    this.vistos.clear()
    this.falhas.clear()
  }

  /** Uma olhada por vez. Quem chega no meio de uma espera uma nova, que já vê o que mudou. */
  private async olhar(): Promise<void> {
    if (this.olhando && this.relogio) return this.olhando
    const anterior = this.olhando
    const proxima = (async () => {
      await anterior
      await this.olharAgora()
    })()
    this.olhando = proxima
    try {
      await proxima
    } finally {
      if (this.olhando === proxima) this.olhando = null
    }
  }

  private async olharAgora(): Promise<void> {
    const { vez } = this
    const espera = this.opcoes.esperaAposFalha ?? ESPERA_APOS_FALHA_MS
    for (const vigiado of this.vigiados) {
      if (vez !== this.vez) return
      const { id, lugares } = vigiado
      if (Date.now() - (this.falhas.get(id) ?? -Infinity) < espera) continue
      try {
        const arquivos = await procurar(lugares, this.opcoes.steamId())
        if (vez !== this.vez) return
        const agora = arquivos.map((a) => `${a.caminho} ${a.tamanho} ${a.mudouEm}`).join('\n')
        if (this.vistos.get(id) === agora) continue
        await this.opcoes.aoMudar(vigiado, arquivos)
        if (vez !== this.vez) return
        this.vistos.set(id, agora)
        this.falhas.delete(id)
      } catch (erro) {
        if (vez !== this.vez) return
        // O jogo pode estar gravando, ou a internet pode ter caído. Outra olhada tenta de novo.
        this.falhas.set(id, Date.now())
        console.error('Conquistas do save:', erro)
      }
    }
  }
}
