import { spawn, type ChildProcess } from 'node:child_process'
import { readdir, readFile, readlink } from 'node:fs/promises'
import { basename, join, win32 } from 'node:path'
import { createInterface } from 'node:readline'

const INTERVALO_MS = 10_000
const INTERPRETES = /^(sh|bash|dash|zsh|python[\d.]*)$/

/**
 * Escreve os programas abertos em uma linha, de tempos em tempos. Um jogo protegido pode esconder o caminho; nesse caso
 * vai só o nome. Termina sozinho se o Kymera fechar.
 */
const ROTEIRO = `
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
while (Get-Process -Id $env:KYMERA_PROCESSO -ErrorAction SilentlyContinue) {
  $abertos = foreach ($p in Get-Process) { if ($p.Path) { $p.Path } else { $p.ProcessName } }
  [Console]::Out.WriteLine((@($abertos) | Sort-Object -Unique) -join '|')
  Start-Sleep -Milliseconds ([int]$env:KYMERA_INTERVALO)
}
`

/** Caminhos dos programas abertos. Os de dentro do Wine viram caminhos do Linux, e os do disco C começam em `/drive_c`. */
export async function lerAbertosNoLinux(proc = '/proc'): Promise<string[]> {
  const pids = (await readdir(proc)).filter((nome) => /^\d+$/.test(nome))
  const achados = await Promise.all(
    pids.map(async (pid) => {
      // O processo pode fechar durante a leitura, ou ser de outra pessoa.
      const exe = await readlink(join(proc, pid, 'exe')).catch(() => '')
      const [programa = '', arquivo = ''] = (await readFile(join(proc, pid, 'cmdline'), 'utf8').catch(() => '')).split('\0')
      const doWindows = /^([a-z]):(\\.*)$/i.exec(programa)
      if (doWindows) {
        const caminho = doWindows[2]!.replaceAll('\\', '/')
        return [doWindows[1]!.toLowerCase() === 'c' ? `/drive_c${caminho}` : caminho]
      }
      return [exe, programa, INTERPRETES.test(basename(programa)) ? arquivo : '']
    })
  )
  return achados.flat().filter((caminho) => caminho.startsWith('/'))
}

export function estaAberto(executavel: string, abertos: string[], plataforma = process.platform): boolean {
  if (plataforma === 'win32') {
    const alvo = executavel.toLowerCase()
    const nome = win32.basename(alvo, '.exe')
    return abertos.some((a) => a.toLowerCase() === alvo || a.toLowerCase() === nome)
  }
  return abertos.some(
    (a) => a === executavel || (a.startsWith('/drive_c/') && executavel.toLowerCase().endsWith(a.toLowerCase()))
  )
}

/** Diz de tempos em tempos quais programas estão abertos, enquanto `preciso` responder que sim. Devolve como parar. */
export function acompanharAbertos(
  aoLer: (abertos: string[]) => void,
  preciso: () => boolean,
  intervalo = INTERVALO_MS
): () => void {
  let powershell: ChildProcess | null = null
  let lendo = false
  const noWindows = () => {
    if (!preciso()) {
      powershell?.kill()
      return
    }
    if (powershell) return
    const processo = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ROTEIRO], {
      env: { ...process.env, KYMERA_PROCESSO: String(process.pid), KYMERA_INTERVALO: String(intervalo) },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore']
    })
    powershell = processo
    createInterface({ input: processo.stdout }).on('line', (linha) => aoLer(linha.split('|')))
    const terminou = () => {
      if (powershell === processo) powershell = null
    }
    processo.once('error', (erro) => {
      console.error('Não foi possível ver os programas abertos:', erro)
      terminou()
    })
    processo.once('close', terminou)
  }
  const noLinux = async () => {
    if (lendo || !preciso()) return
    lendo = true
    try {
      aoLer(await lerAbertosNoLinux())
    } catch (erro) {
      console.error('Não foi possível ver os programas abertos:', erro)
    } finally {
      lendo = false
    }
  }
  if (process.platform !== 'win32' && process.platform !== 'linux') return () => {}
  const ver = process.platform === 'win32' ? noWindows : () => void noLinux()
  ver()
  const relogio = setInterval(ver, intervalo)
  return () => {
    clearInterval(relogio)
    powershell?.kill()
  }
}

interface Opcoes {
  jogos(): { id: string; executavel: string }[]
  rodando(id: string): boolean
  comecar(id: string): void
  terminar(id: string): void
}

/** Conta os jogos adicionados à mão que a pessoa abre por um atalho ou por outro programa. */
export class PorFora {
  private readonly contados = new Set<string>()

  constructor(private readonly opcoes: Opcoes) {}

  receber(abertos: string[]): void {
    const { jogos, rodando, comecar, terminar } = this.opcoes
    const agora = new Set(jogos().filter((j) => estaAberto(j.executavel, abertos)).map((j) => j.id))
    for (const id of this.contados) {
      if (agora.has(id) && rodando(id)) continue
      this.contados.delete(id)
      if (rodando(id)) terminar(id)
    }
    for (const id of agora) {
      // Quem já está sendo contado foi aberto pelo Kymera ou pela Steam.
      if (rodando(id)) continue
      this.contados.add(id)
      comecar(id)
    }
  }
}
