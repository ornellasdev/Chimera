import { spawn } from 'node:child_process'

/**
 * Espera um programa da pasta abrir e, depois, todos fecharem. Um jogo protegido pode esconder o
 * caminho do processo; nesse caso vale o nome. Termina sozinho se o Kymera fechar.
 */
const ROTEIRO = `
$pasta = $env:KYMERA_VIGIAR.TrimEnd('\\', '/') + [IO.Path]::DirectorySeparatorChar
$nomes = @(Get-ChildItem -LiteralPath $pasta -Filter *.exe -Recurse -File -ErrorAction SilentlyContinue |
  ForEach-Object { $_.BaseName })
function Aberto {
  foreach ($p in Get-Process) {
    if ($p.Path) {
      if ($p.Path.StartsWith($pasta, [StringComparison]::OrdinalIgnoreCase)) { return $true }
    } elseif ($nomes -contains $p.ProcessName) { return $true }
  }
  return $false
}
function Sozinho { -not (Get-Process -Id $env:KYMERA_PROCESSO -ErrorAction SilentlyContinue) }
$limite = (Get-Date).AddMinutes(10)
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

const vigiadas = new Set<string>()

interface Avisos {
  aoAbrir: () => void
  aoFechar: () => void
}

/** Acompanha um jogo que outro programa abre, pela pasta em que ele está. Só funciona no Windows. */
export function vigiarPasta(pasta: string, { aoAbrir, aoFechar }: Avisos): void {
  if (process.platform !== 'win32' || vigiadas.has(pasta)) return
  vigiadas.add(pasta)
  const processo = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ROTEIRO], {
    env: { ...process.env, KYMERA_VIGIAR: pasta, KYMERA_PROCESSO: String(process.pid) },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore']
  })
  processo.stdout.once('data', aoAbrir)
  processo.once('error', (erro) => {
    console.error('Não foi possível acompanhar o jogo:', erro)
    vigiadas.delete(pasta)
  })
  processo.once('close', () => {
    vigiadas.delete(pasta)
    aoFechar()
  })
}
