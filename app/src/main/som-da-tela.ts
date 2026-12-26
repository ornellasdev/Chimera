import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { app } from 'electron'
import { limparAmbiente } from './comando'
import { ligacoesQueFaltam, SAIDA, type ObjetoDoPipeWire } from './pipewire'

const executar = promisify(execFile)
/** Um jogo que começa a tocar depois também entra. */
const PROCURAR_MS = 2_000
/** O nome da fonte de som na lista de microfones do navegador. */
const FONTE = 'Kymera-som-da-tela'

/**
 * No Linux, o Electron não captura o som do computador. Este cria uma saída de som que ninguém ouve,
 * liga nela os outros programas, sem tirar o som deles das caixas, e a oferece como um microfone.
 */
export class SomDaTela {
  private modulos: string[] = []
  private relogio: ReturnType<typeof setInterval> | undefined
  private vez: Promise<unknown> = Promise.resolve()

  /** Devolve o nome da fonte de som, ou nulo em um computador sem o PipeWire. */
  ligar(): Promise<string | null> {
    return this.enfileirar(async () => {
      if (this.modulos.length > 0) return FONTE
      try {
        await this.limpar()
        await this.carregar('module-null-sink', `sink_name=${SAIDA}`, `sink_properties=device.description=Kymera-tela`)
        await this.carregar(
          'module-remap-source',
          `master=${SAIDA}.monitor`,
          'source_name=kymera_som',
          `source_properties=device.description=${FONTE}`
        )
        await this.juntar()
      } catch (erro) {
        console.error('Som da tela:', erro)
        await this.descarregar()
        return null
      }
      this.relogio = setInterval(() => void this.enfileirar(() => this.juntar()).catch(() => {}), PROCURAR_MS)
      return FONTE
    })
  }

  desligar(): Promise<void> {
    return this.enfileirar(() => this.descarregar())
  }

  /** O aplicativo está terminando, e não dá para esperar. */
  desligarAgora(): void {
    clearInterval(this.relogio)
    for (const modulo of this.modulos.splice(0).reverse()) {
      try {
        execFileSync('pactl', ['unload-module', modulo], { env: limparAmbiente(process.env), stdio: 'ignore', timeout: 2_000 })
      } catch {
        // A próxima transmissão limpa o que sobrou.
      }
    }
  }

  private async juntar(): Promise<void> {
    if (this.modulos.length === 0) return
    const { stdout } = await executar('pw-dump', [], { env: limparAmbiente(process.env), maxBuffer: 64 * 1024 * 1024 })
    const nossos = new Set([process.pid, ...app.getAppMetrics().map((p) => p.pid)])
    for (const [de, para] of ligacoesQueFaltam(JSON.parse(stdout) as ObjetoDoPipeWire[], nossos)) {
      // O programa pode ter parado de tocar neste meio tempo.
      await executar('pw-link', [String(de), String(para)], { env: limparAmbiente(process.env) }).catch(() => {})
    }
  }

  private async carregar(...modulo: string[]): Promise<void> {
    const { stdout } = await executar('pactl', ['load-module', ...modulo], { env: limparAmbiente(process.env) })
    this.modulos.push(stdout.trim())
  }

  private async descarregar(): Promise<void> {
    clearInterval(this.relogio)
    for (const modulo of this.modulos.splice(0).reverse()) {
      await executar('pactl', ['unload-module', modulo], { env: limparAmbiente(process.env) }).catch((erro) =>
        console.error('Som da tela:', erro)
      )
    }
  }

  /** Apaga o que sobrou de uma vez em que o Kymera fechou de repente. */
  private async limpar(): Promise<void> {
    const { stdout } = await executar('pactl', ['list', 'short', 'modules'], { env: limparAmbiente(process.env) })
    for (const linha of stdout.split('\n').reverse()) {
      if (linha.includes(SAIDA)) {
        await executar('pactl', ['unload-module', linha.split('\t')[0]!], { env: limparAmbiente(process.env) })
      }
    }
  }

  private enfileirar<T>(fazer: () => Promise<T>): Promise<T> {
    const tarefa = this.vez.then(fazer)
    this.vez = tarefa.catch(() => {})
    return tarefa
  }
}
