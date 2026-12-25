import { mkdirSync, writeFileSync } from 'node:fs'
import { open, readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'

/** O MangoHud escreve uma linha a cada intervalo, e o valor mostrado é a média das últimas. */
const INTERVALO_MS = 250
const LINHAS_NA_MEDIA = 8
/** Sem linhas novas, o jogo fechou ou parou de desenhar. */
const PARADO_MS = 3_000
/** Uma medição sem uso há este tempo já não é do jogo aberto. */
const VELHA_MS = 60_000
/** As últimas linhas cabem com folga. */
const FIM_DO_ARQUIVO = 4_096

/** A primeira coluna é o FPS. A última linha pode ter sido lida pela metade, e a primeira, cortada. */
export function lerFps(fim: string): number | null {
  const valores = fim
    .split('\n')
    .slice(1, -1)
    .map((linha) => Number(/^(\d+(?:\.\d+)?),/.exec(linha)?.[1]))
    .filter((n) => n > 0)
    .slice(-LINHAS_NA_MEDIA)
  if (valores.length === 0) return null
  // A média do tempo de cada quadro, para um pico curto não puxar o resultado.
  return Math.round(valores.length / valores.reduce((soma, n) => soma + 1 / n, 0))
}

/** Os FPS que o MangoHud conta dentro do jogo e grava em um arquivo. Só para quem escolher. */
export class MangoHud {
  readonly configuracao: string
  private readonly medicoes: string

  constructor(pasta: string) {
    this.configuracao = join(pasta, 'mangohud.conf')
    this.medicoes = join(pasta, 'medicoes')
  }

  /** O que a pessoa cola nas opções de inicialização de um jogo da Steam. */
  get opcoesDaSteam(): string {
    return `MANGOHUD_CONFIGFILE="${this.configuracao}" mangohud %command%`
  }

  /** Desligado, o arquivo continua valendo para os jogos da Steam que ainda o usam, mas nada é gravado. */
  preparar(medir: boolean): void {
    const linhas = ['no_display', ...(medir ? [`output_folder=${this.medicoes}`, 'autostart_log=1', `log_interval=${INTERVALO_MS}`] : [])]
    try {
      mkdirSync(this.medicoes, { recursive: true })
      writeFileSync(this.configuracao, linhas.join('\n') + '\n')
    } catch (erro) {
      console.error('Não foi possível preparar o MangoHud:', erro)
    }
  }

  async ler(agora = Date.now()): Promise<number | null> {
    const abertas = (await this.listar()).filter((m) => !m.caminho.endsWith('_summary.csv') && agora - m.mudou < PARADO_MS)
    const atual = abertas.sort((a, b) => b.mudou - a.mudou)[0]
    if (!atual) return null
    const arquivo = await open(atual.caminho).catch(() => null)
    if (!arquivo) return null
    try {
      const { size } = await arquivo.stat()
      const inicio = Math.max(0, size - FIM_DO_ARQUIVO)
      const { buffer, bytesRead } = await arquivo.read(Buffer.alloc(FIM_DO_ARQUIVO), 0, FIM_DO_ARQUIVO, inicio)
      return lerFps(buffer.toString('utf8', 0, bytesRead))
    } catch {
      return null
    } finally {
      await arquivo.close()
    }
  }

  async limpar(agora = Date.now()): Promise<void> {
    const velhas = (await this.listar()).filter((m) => agora - m.mudou > VELHA_MS)
    await Promise.all(velhas.map((m) => rm(m.caminho, { force: true }).catch(() => undefined)))
  }

  private async listar(): Promise<{ caminho: string; mudou: number }[]> {
    const nomes = (await readdir(this.medicoes).catch(() => [])).filter((n) => n.endsWith('.csv'))
    const achadas = nomes.map(async (nome) => {
      const caminho = join(this.medicoes, nome)
      const mudou = await stat(caminho).then((s) => s.mtimeMs).catch(() => null)
      return mudou === null ? [] : [{ caminho, mudou }]
    })
    return (await Promise.all(achadas)).flat()
  }
}
