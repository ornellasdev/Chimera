import { spawn } from 'node:child_process'

/**
 * Espera um programa da pasta abrir e, depois, todos fecharem. Um jogo protegido pode esconder o
 * caminho do processo; nesse caso vale o nome. Com `KYMERA_DESDE`, o que já estava aberto antes não
 * conta. Termina sozinho se o Kymera fechar.
 */
const ROTEIRO = `
$pasta = $env:KYMERA_VIGIAR.TrimEnd('\\', '/') + [IO.Path]::DirectorySeparatorChar
$nomes = @(Get-ChildItem -LiteralPath $pasta -Filter *.exe -Recurse -File -ErrorAction SilentlyContinue |
  ForEach-Object { $_.BaseName })
$desde = if ($env:KYMERA_DESDE) { [DateTimeOffset]::FromUnixTimeMilliseconds([long]$env:KYMERA_DESDE).LocalDateTime }
function Antigo($p) {
  if (-not $desde) { return $false }
  try { return $p.StartTime -and $p.StartTime -lt $desde } catch { return $false }
}
function Aberto {
  foreach ($p in Get-Process) {
    if (Antigo $p) { continue }
    if ($p.Path) {
      if ($p.Path.StartsWith($pasta, [StringComparison]::OrdinalIgnoreCase)) { return $true }
    } elseif ($nomes -contains $p.ProcessName) { return $true }
  }
  return $false
}
function Sozinho { -not (Get-Process -Id $env:KYMERA_PROCESSO -ErrorAction SilentlyContinue) }
$limite = (Get-Date).AddSeconds([int]$env:KYMERA_ESPERA)
while (-not (Aberto)) {
  if ((Sozinho) -or (Get-Date) -gt $limite) { exit }
  Start-Sleep -Seconds 2
}
[Console]::Out.WriteLine('aberto')
$ausencias = 0
while ($ausencias -lt 2 -and -not (Sozinho)) {
  Start-Sleep -Seconds 5
  if (Aberto) { $ausencias = 0 } else { $ausencias++ }
}
`

/** Tempo para o outro programa abrir. */
const ESPERA_DA_LOJA_S = 10 * 60
const ESPERA_DO_INICIADOR_S = 15
/** Depois de um tempo aberto, ou o outro programa já abriu, ou aquele era o próprio jogo. */
const ESPERA_CURTA_S = 2
const PARTIDA_MS = 60_000

const vigiadas = new Set<string>()

interface Avisos {
  aoAbrir: () => void
  aoFechar: () => void
}

/** Acompanha um jogo que outro programa abre, pela pasta em que ele está. Só funciona no Windows. */
export function vigiarPasta(pasta: string, { aoAbrir, aoFechar }: Avisos): void {
  if (process.platform !== 'win32' || vigiadas.has(pasta)) return
  vigiadas.add(pasta)
  rodar(pasta, { KYMERA_ESPERA: String(ESPERA_DA_LOJA_S) }, {
    aoAbrir,
    aoFechar: () => {
      vigiadas.delete(pasta)
      aoFechar()
    }
  })
}

/**
 * Para um jogo cujo arquivo só abre outro programa da mesma pasta e fecha. Responde `true` depois de
 * esse programa fechar, ou `false` se nenhum abriu desde `desde`. Só funciona no Windows.
 */
export function continuaNaPasta(pasta: string, desde: number): Promise<boolean> {
  if (process.platform !== 'win32') return Promise.resolve(false)
  return new Promise((responder) => {
    let abriu = false
    const espera = Date.now() - desde > PARTIDA_MS ? ESPERA_CURTA_S : ESPERA_DO_INICIADOR_S
    rodar(pasta, { KYMERA_ESPERA: String(espera), KYMERA_DESDE: String(desde) }, {
      aoAbrir: () => (abriu = true),
      aoFechar: () => responder(abriu)
    })
  })
}

function rodar(pasta: string, opcoes: Record<string, string>, { aoAbrir, aoFechar }: Avisos): void {
  const processo = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ROTEIRO], {
    env: { ...process.env, ...opcoes, KYMERA_VIGIAR: pasta, KYMERA_PROCESSO: String(process.pid) },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore']
  })
  let terminou = false
  const terminar = () => {
    if (terminou) return
    terminou = true
    aoFechar()
  }
  processo.stdout.once('data', aoAbrir)
  processo.once('error', (erro) => {
    console.error('Não foi possível acompanhar o jogo:', erro)
    terminar()
  })
  processo.once('close', terminar)
}
