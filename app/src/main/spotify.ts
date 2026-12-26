import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { promisify } from 'node:util'
import type { Musica } from '../compartilhado/musica'
import { limparAmbiente } from './comando'

const executar = promisify(execFile)
const OLHAR_MS = 10_000

/** O endereço padrão dos tocadores no Linux: https://specifications.freedesktop.org/mpris-spec/latest/ */
const PERGUNTA = [
  '--user', '--json=short', '--auto-start=no', '--timeout=3', 'call',
  'org.mpris.MediaPlayer2.spotify', '/org/mpris/MediaPlayer2',
  'org.freedesktop.DBus.Properties', 'GetAll', 's', 'org.mpris.MediaPlayer2.Player'
]

/** Lê a resposta do `busctl`. Um anúncio, um podcast ou um arquivo do próprio computador não contam como música. */
export function lerDoLinux(saida: string): Musica | null {
  const { PlaybackStatus: situacao, Metadata: dados } = JSON.parse(saida).data[0]
  if (situacao?.data !== 'Playing') return null
  const ler = (campo: string) => dados?.data?.[campo]?.data
  const faixa = /^(?:\/com\/spotify\/track\/|spotify:track:)([A-Za-z0-9]{22})$/.exec(String(ler('mpris:trackid')))?.[1]
  const nome = ler('xesam:title')
  const artista = [ler('xesam:artist') ?? []].flat().join(', ')
  return faixa && nome && artista ? { nome, artista, faixa } : null
}

/**
 * Pergunta aos controles de mídia do Windows, os mesmos da tela de bloqueio, e escreve uma linha a cada mudança:
 * https://learn.microsoft.com/uwp/api/windows.media.control. Termina sozinho se o Kymera fechar.
 */
const ROTEIRO = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$tarefa = [WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1'
} | Select-Object -First 1
function Esperar($pedido, $tipo) {
  $espera = $tarefa.MakeGenericMethod($tipo).Invoke($null, @($pedido))
  if (-not $espera.Wait(5000)) { throw 'demorou' }
  $espera.Result
}
$central = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$ficha = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
$controles = Esperar ($central::RequestAsync()) $central
$antes = ''
while (Get-Process -Id $env:KYMERA_PROCESSO -ErrorAction SilentlyContinue) {
  $agora = 'null'
  try {
    foreach ($sessao in $controles.GetSessions()) {
      if ($sessao.SourceAppUserModelId -notlike '*Spotify*') { continue }
      if ([string]$sessao.GetPlaybackInfo().PlaybackStatus -ne 'Playing') { continue }
      $musica = Esperar ($sessao.TryGetMediaPropertiesAsync()) $ficha
      $agora = ConvertTo-Json -Compress @{ nome = [string]$musica.Title; artista = [string]$musica.Artist }
    }
  } catch { $agora = 'null' }
  if ($agora -ne $antes) {
    [Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($agora)))
    $antes = $agora
  }
  Start-Sleep -Milliseconds ${OLHAR_MS}
}
`

export const abrirRoteiro = () =>
  spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ROTEIRO], {
    env: { ...process.env, KYMERA_PROCESSO: String(process.pid) },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  })

/** Lê uma linha do roteiro. Nos anúncios, o artista falta ou é o próprio Spotify. */
export function lerDoWindows(linha: string): Musica | null {
  const limpa = linha.trim()
  if (!limpa) return null
  try {
    const lida = JSON.parse(Buffer.from(limpa, 'base64').toString('utf8'))
    return lida?.nome && lida.artista && lida.artista !== 'Spotify' ? { nome: lida.nome, artista: lida.artista, faixa: null } : null
  } catch {
    return null
  }
}

/** A música que toca no aplicativo do Spotify deste computador. Nada é lido com a opção desligada. */
export class Spotify {
  tocando: Musica | null = null
  private ligado = false
  private relogio: NodeJS.Timeout | undefined
  private roteiro: ChildProcess | null = null

  constructor(private readonly aoMudar: () => void) {}

  ligar(ligado: boolean): void {
    if (ligado === this.ligado) return
    this.ligado = ligado
    clearInterval(this.relogio)
    this.roteiro?.kill()
    this.roteiro = null
    this.tocando = null
    if (!ligado) return
    if (process.platform === 'win32') this.ouvirWindows()
    if (process.platform !== 'linux') return
    void this.olharLinux()
    this.relogio = setInterval(() => void this.olharLinux(), OLHAR_MS)
  }

  private async olharLinux(): Promise<void> {
    // Com o Spotify fechado, o comando falha.
    const musica = await executar('busctl', PERGUNTA, { env: limparAmbiente(process.env) }).then(
      ({ stdout }) => lerDoLinux(stdout)
    ).catch(() => null)
    this.mudar(musica)
  }

  private ouvirWindows(): void {
    const roteiro = abrirRoteiro()
    this.roteiro = roteiro
    let resto = ''
    roteiro.stdout.on('data', (dados: Buffer) => {
      const linhas = (resto + dados).split('\n')
      resto = linhas.pop()!
      if (this.roteiro === roteiro) for (const linha of linhas) this.mudar(lerDoWindows(linha))
    })
    roteiro.stderr.on('data', (erro: Buffer) => console.error('Spotify:', erro.toString()))
    roteiro.once('error', (erro) => console.error('Spotify:', erro))
    roteiro.once('close', () => {
      if (this.roteiro === roteiro) this.mudar(null)
    })
  }

  private mudar(musica: Musica | null): void {
    // A pessoa pode ter desligado durante a leitura.
    if (!this.ligado || JSON.stringify(musica) === JSON.stringify(this.tocando)) return
    this.tocando = musica
    this.aoMudar()
  }
}
