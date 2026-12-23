import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import type { AppUpdater } from 'electron-updater'
import { ErroAtualizacao, type Motor } from './atualizacao'
import { limparAmbiente } from './comando'

type Instalacao = 'appimage' | 'pacman' | 'nsis'

/** Como esta cópia foi instalada, ou `null` se ela não se atualiza sozinha. */
function descobrirInstalacao(): Instalacao | null {
  // Vazia, a variável desliga a procura. Com um endereço, troca o lugar das versões, para testes.
  if (!app.isPackaged || process.env.KYMERA_ATUALIZACOES === '') return null
  // A Microsoft Store atualiza sozinha o que instala.
  if (process.platform === 'win32') return process.windowsStore ? null : 'nsis'
  if (process.platform !== 'linux') return null
  if (process.env.APPIMAGE) return 'appimage'
  try {
    const tipo = readFileSync(join(process.resourcesPath, 'package-type'), 'utf8').trim()
    return tipo === 'pacman' ? 'pacman' : null
  } catch {
    return null
  }
}

/** Instala com o pacman. O sistema mostra a própria janela de senha. */
function instalarComPacman(pacote: string): Promise<void> {
  return new Promise((resolver, rejeitar) => {
    const processo = spawn('pkexec', ['pacman', '-U', '--noconfirm', pacote], {
      env: limparAmbiente(process.env),
      stdio: ['ignore', 'ignore', 'pipe']
    })
    let saida = ''
    processo.stderr.on('data', (parte) => (saida += parte))
    processo.once('error', rejeitar)
    processo.once('close', (codigo) => {
      if (codigo === 0) resolver()
      else if (codigo === 126) rejeitar(new ErroAtualizacao('A senha não foi informada. Nada mudou.'))
      else rejeitar(new Error(`O pacman terminou com o código ${codigo}: ${saida}`))
    })
  })
}

/** O atualizador só é carregado quando é usado, para não atrasar a abertura. */
async function criarAtualizador(instalacao: Instalacao): Promise<AppUpdater> {
  const { AppImageUpdater, NsisUpdater, PacmanUpdater } = await import('electron-updater')
  const Atualizador = { appimage: AppImageUpdater, pacman: PacmanUpdater, nsis: NsisUpdater }[instalacao]
  const atualizador = new Atualizador()
  atualizador.logger = null
  atualizador.autoDownload = false
  atualizador.autoInstallOnAppQuit = false
  // Sem alguém ouvindo, um erro derrubaria o aplicativo. Quem chama já recebe a falha.
  atualizador.on('error', () => {})
  const endereco = process.env.KYMERA_ATUALIZACOES
  if (endereco) atualizador.setFeedURL({ provider: 'generic', url: endereco })
  return atualizador
}

export function criarMotor(): Motor | null {
  const instalacao = descobrirInstalacao()
  if (!instalacao) return null

  let carregado: Promise<AppUpdater> | undefined
  const carregar = () => (carregado ??= criarAtualizador(instalacao))
  let baixado = ''

  return {
    pedeSenha: instalacao === 'pacman',

    async procurar() {
      const resposta = await (await carregar()).checkForUpdates()
      if (!resposta?.isUpdateAvailable) return null
      const { version, releaseNotes } = resposta.updateInfo
      return { versao: version, notas: typeof releaseNotes === 'string' ? releaseNotes : '' }
    },

    async baixar(aoProgredir) {
      const atualizador = await carregar()
      const ouvir = ({ percent }: { percent: number }) => aoProgredir(percent)
      atualizador.on('download-progress', ouvir)
      try {
        baixado = (await atualizador.downloadUpdate())[0] ?? ''
      } finally {
        atualizador.off('download-progress', ouvir)
      }
    },

    async instalar() {
      const atualizador = await carregar()
      if (instalacao === 'pacman') {
        await instalarComPacman(baixado)
        app.relaunch()
        app.quit()
        return
      }
      const falha = new Promise<never>((_, rejeitar) => atualizador.once('error', rejeitar))
      // A versão nova pode abrir antes de esta fechar.
      app.releaseSingleInstanceLock()
      atualizador.quitAndInstall(true, true)
      // Se der certo, o aplicativo fecha antes de a espera terminar.
      const espera = new Promise<never>((_, rejeitar) =>
        setTimeout(() => rejeitar(new Error('O instalador não abriu.')), 30_000)
      )
      await Promise.race([falha, espera]).catch((erro) => {
        app.requestSingleInstanceLock()
        throw erro
      })
    }
  }
}
