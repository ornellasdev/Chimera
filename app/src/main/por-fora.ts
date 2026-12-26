import { spawn, type ChildProcess } from 'node:child_process'
import { readdir, readFile, readlink } from 'node:fs/promises'
import { basename, isAbsolute, join, posix, relative, win32 } from 'node:path'
import { createInterface } from 'node:readline'

const INTERVALO_MS = 10_000
/** O jogo costuma ficar a poucas pastas da raiz, como em `Jogo/Binaries/Win64`. */
const NIVEIS_DA_PASTA = 5
/** De tempos em tempos, a pasta é lida de novo: uma atualização do jogo pode trazer outro programa. */
const VALIDADE_DA_PASTA_MS = 30 * 60_000
/** Programas que vêm com o jogo e podem ficar abertos sem ele. */
const AUXILIARES = /crash|report|browser|unins|setup|install|redist|anticheat|battleye|service|update|helper/i
const INTERPRETES = /^(sh|bash|dash|zsh|python[\d.]*)$/

/**
 * Escreve os programas abertos em uma linha, de tempos em tempos. Um jogo protegido pode esconder o caminho; nesse caso
 * vai só o nome. A lista é pedida ao Windows, sem abrir nenhum programa para leitura, porque um sistema antitrapaça pode
 * estranhar isso; o `Get-Process`, que abre, só é usado se o Windows não responder. Termina sozinho se o Kymera fechar.
 */
const ROTEIRO = `
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
while (Get-Process -Id $env:KYMERA_PROCESSO -ErrorAction SilentlyContinue) {
  $abertos = try {
    foreach ($p in Get-CimInstance Win32_Process -Property Name, ExecutablePath -ErrorAction Stop) {
      if ($p.ExecutablePath) { $p.ExecutablePath } else { $p.Name -replace '\\.exe$', '' }
    }
  } catch {
    foreach ($p in Get-Process) { if ($p.Path) { $p.Path } else { $p.ProcessName } }
  }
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

const lidas = new Map<string, { quando: number; programas: Promise<Set<string>> }>()

/** Nomes dos programas de uma pasta, sem o `.exe` e em minúsculas. */
async function programasDaPasta(pasta: string, niveis = NIVEIS_DA_PASTA): Promise<string[]> {
  const itens = await readdir(pasta, { withFileTypes: true }).catch(() => [])
  const nomes = itens.filter((i) => i.isFile() && /\.exe$/i.test(i.name)).map((i) => i.name.slice(0, -4).toLowerCase())
  if (niveis === 0) return nomes
  const dentro = itens.filter((i) => i.isDirectory()).map((i) => programasDaPasta(join(pasta, i.name), niveis - 1))
  return [...nomes, ...(await Promise.all(dentro)).flat()]
}

function lerPasta(pasta: string): Promise<Set<string>> {
  const lida = lidas.get(pasta)
  if (lida && Date.now() - lida.quando < VALIDADE_DA_PASTA_MS) return lida.programas
  const programas = programasDaPasta(pasta).then((nomes) => new Set(nomes))
  lidas.set(pasta, { quando: Date.now(), programas })
  return programas
}

/** Quais jogos das lojas estão abertos, pela pasta de cada um. Um programa conta para um jogo só. */
export async function abertosNasPastas(
  jogos: { id: string; pasta: string }[],
  abertos: string[],
  plataforma = process.platform
): Promise<Set<string>> {
  const { sep, basename: nomeDe } = plataforma === 'win32' ? win32 : posix
  const igualar = (caminho: string) => (plataforma === 'win32' ? caminho.toLowerCase() : caminho)
  const raiz = (pasta: string) => igualar(pasta.endsWith(sep) ? pasta : pasta + sep)
  const estaNela = (pasta: string, aberto: string) => {
    if (plataforma === 'win32' || !aberto.startsWith('/drive_c/')) return igualar(aberto).startsWith(raiz(pasta))
    // Do que roda pelo Wine, só se sabe o caminho a partir do disco C.
    const disco = pasta.indexOf('/drive_c/')
    return disco >= 0 && aberto.toLowerCase().startsWith(raiz(pasta.slice(disco)).toLowerCase())
  }
  // Entre uma pasta e outra que está dentro dela, vale a de dentro.
  const porPasta = [...jogos].sort((a, b) => b.pasta.length - a.pasta.length)
  const achados = new Set<string>()
  for (const aberto of abertos) {
    if (AUXILIARES.test(nomeDe(aberto))) continue
    if (aberto.includes(sep)) {
      const jogo = porPasta.find((j) => estaNela(j.pasta, aberto))
      if (jogo) achados.add(jogo.id)
      continue
    }
    // Só há o nome. Se ele existir em jogos de pastas diferentes, não dá para saber qual é.
    const programas = await Promise.all(porPasta.map(({ pasta }) => lerPasta(pasta)))
    const possiveis = porPasta.filter((_, i) => programas[i]!.has(aberto.toLowerCase()))
    if (new Set(possiveis.map((j) => raiz(j.pasta))).size === 1) achados.add(possiveis[0]!.id)
  }
  return achados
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

function estaDentro(pasta: string, arquivo: string): boolean {
  const caminho = relative(pasta, arquivo)
  return caminho !== '' && !caminho.startsWith('..') && !isAbsolute(caminho)
}

interface Opcoes {
  /** Os adicionados à mão, reconhecidos pelo arquivo. */
  jogos(): { id: string; executavel: string }[]
  /** Os das lojas, reconhecidos pela pasta. */
  dasLojas(): { id: string; pasta: string }[]
  rodando(id: string): boolean
  comecar(id: string): void
  terminar(id: string): void
}

/** Conta os jogos que a pessoa abre por um atalho, pela loja ou por outro programa. */
export class PorFora {
  private readonly contados = new Set<string>()

  constructor(private readonly opcoes: Opcoes) {}

  async receber(abertos: string[]): Promise<void> {
    const { jogos, dasLojas, rodando, comecar, terminar } = this.opcoes
    const aMao = jogos()
    // Quem já tinha adicionado o jogo à mão continua com as horas nele, e não em dois lugares.
    const daLoja = dasLojas().filter(({ pasta }) => !aMao.some((j) => estaDentro(pasta, j.executavel)))
    const agora = await abertosNasPastas(daLoja, abertos)
    for (const j of aMao) if (estaAberto(j.executavel, abertos)) agora.add(j.id)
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
