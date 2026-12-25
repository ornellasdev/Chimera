import { spawn, type ChildProcess } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { cpus } from 'node:os'
import { join } from 'node:path'
import type { Desempenho } from '../../compartilhado/overlay'
import { limparAmbiente } from '../comando'

const INTERVALO_S = 2

export interface Tempos {
  ocupado: number
  total: number
}

export function somarTempos(nucleos: { times: Record<string, number> }[]): Tempos {
  let [ocupado, total] = [0, 0]
  for (const { times } of nucleos) {
    const soma = Object.values(times).reduce((a, b) => a + b, 0)
    total += soma
    ocupado += soma - (times.idle ?? 0)
  }
  return { ocupado, total }
}

export function usoDoProcessador(antes: Tempos, agora: Tempos): number | null {
  const total = agora.total - antes.total
  return total > 0 ? Math.round(((agora.ocupado - antes.ocupado) / total) * 100) : null
}

type Placa = Pick<Desempenho, 'gpu' | 'temperatura'>
const SEM_PLACA: Placa = { gpu: null, temperatura: null }

/** Uma linha do `nvidia-smi`, como `83, 68`. O que a placa não informa vem como `[N/A]`. */
export function lerNvidia(linha: string): Placa {
  const [gpu, temperatura] = linha.split(',').map((parte) => (/^\s*\d+\s*$/.test(parte) ? Number(parte) : null))
  return { gpu: gpu ?? null, temperatura: temperatura ?? null }
}

/** As placas da AMD contam o uso em arquivos do Linux. */
export async function lerAmd(pasta = '/sys/class/drm'): Promise<Placa> {
  const numero = async (arquivo: string) => {
    const texto = await readFile(arquivo, 'utf8').catch(() => '')
    return /^\d+\s*$/.test(texto) ? Number(texto) : null
  }
  for (const placa of await readdir(pasta).catch(() => [])) {
    if (!/^card\d+$/.test(placa)) continue
    const aparelho = join(pasta, placa, 'device')
    const gpu = await numero(join(aparelho, 'gpu_busy_percent'))
    if (gpu === null) continue
    const [sensor] = await readdir(join(aparelho, 'hwmon')).catch(() => [])
    const mili = sensor ? await numero(join(aparelho, 'hwmon', sensor, 'temp1_input')) : null
    return { gpu, temperatura: mili === null ? null : Math.round(mili / 1000) }
  }
  return SEM_PLACA
}

/** Mede o computador por fora do jogo, e lê os FPS que o MangoHud gravar, enquanto o overlay está ativo. */
export class Medidor {
  private relogio: ReturnType<typeof setInterval> | undefined
  private nvidia: ChildProcess | null = null
  private placa: Placa | null = null
  private antes: Tempos = { ocupado: 0, total: 0 }

  constructor(
    private readonly aoMedir: (desempenho: Desempenho) => void,
    private readonly lerFps: () => Promise<number | null>
  ) {}

  ligar(): void {
    if (this.relogio) return
    this.antes = somarTempos(cpus())
    this.relogio = setInterval(() => void this.medir(), INTERVALO_S * 1000)
    this.seguirNvidia()
  }

  desligar(): void {
    clearInterval(this.relogio)
    this.relogio = undefined
    this.nvidia?.kill()
    this.nvidia = null
    this.placa = null
  }

  private async medir(): Promise<void> {
    const agora = somarTempos(cpus())
    const cpu = usoDoProcessador(this.antes, agora)
    this.antes = agora
    const placa = this.placa ?? (process.platform === 'linux' ? await lerAmd() : SEM_PLACA)
    const fps = await this.lerFps()
    if (this.relogio) this.aoMedir({ fps, cpu, ...placa })
  }

  /** Vem com o driver, e um processo só escreve uma linha a cada medida. */
  private seguirNvidia(): void {
    const argumentos = ['--id=0', '--query-gpu=utilization.gpu,temperature.gpu', '--format=csv,noheader,nounits', `--loop=${INTERVALO_S}`]
    const processo = spawn('nvidia-smi', argumentos, {
      env: limparAmbiente(process.env),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore']
    })
    this.nvidia = processo
    let resto = ''
    processo.stdout.setEncoding('utf8').on('data', (texto: string) => {
      const linhas = (resto + texto).split('\n')
      resto = linhas.pop()!
      const ultima = linhas.at(-1)
      if (ultima && this.nvidia === processo) this.placa = lerNvidia(ultima)
    })
    // Sem uma placa da NVIDIA, o programa não existe ou termina logo.
    const parar = () => {
      if (this.nvidia === processo) this.placa = null
    }
    processo.once('error', parar)
    processo.once('close', parar)
  }
}
