import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, type FileFilter } from 'electron'
import { CANAIS, type ExecutavelEscolhido, type JogoNaTela, type Resultado } from '../compartilhado/api'
import { Biblioteca } from './biblioteca'
import { limparAmbiente, montarComando, sugerirNome } from './comando'
import { Sessoes } from './sessoes'

const INTERVALO_CONTAGEM_MS = 60_000

const FILTROS: FileFilter[] =
  process.platform === 'win32' ? [{ name: 'Programas', extensions: ['exe'] }] : []

function iniciarProcesso(executavel: string) {
  if (!existsSync(executavel)) {
    throw Object.assign(new Error('Arquivo ausente'), { code: 'ENOENT' })
  }
  const { programa, argumentos, pasta } = montarComando(executavel, process.platform)
  const processo = spawn(programa, argumentos, {
    cwd: pasta,
    env: limparAmbiente(process.env),
    detached: true,
    stdio: 'ignore'
  })
  processo.unref()
  if (programa === 'wine') {
    processo.prependOnceListener('error', (erro: NodeJS.ErrnoException) => {
      if (erro.code === 'ENOENT') erro.code = 'SEM_WINE'
    })
  }
  return processo
}

export function registrarJogos(): void {
  const biblioteca = new Biblioteca(join(app.getPath('userData'), 'biblioteca.json'))
  /** Só entram na biblioteca arquivos que a pessoa escolheu na janela do sistema. */
  const escolhidos = new Set<string>()

  const listar = (): JogoNaTela[] =>
    biblioteca.listar().map((j) => ({ ...j, rodando: sessoes.rodando(j.id) }))

  const avisar = () => {
    for (const janela of BrowserWindow.getAllWindows()) {
      if (!janela.isDestroyed()) janela.webContents.send(CANAIS.jogosMudaram, listar())
    }
  }
  const sessoes = new Sessoes({ biblioteca, iniciar: iniciarProcesso, aoMudar: avisar })

  const eAvisar = (resultado: Resultado): Resultado => {
    if (resultado.ok) avisar()
    return resultado
  }

  ipcMain.handle(CANAIS.listarJogos, listar)

  ipcMain.handle(CANAIS.escolherExecutavel, async (evento): Promise<ExecutavelEscolhido | null> => {
    const janela = BrowserWindow.fromWebContents(evento.sender)
    if (!janela) return null
    const { filePaths } = await dialog.showOpenDialog(janela, {
      title: 'Escolher o arquivo do jogo',
      properties: ['openFile'],
      filters: FILTROS
    })
    const caminho = filePaths[0]
    if (!caminho) return null
    escolhidos.add(caminho)
    return { caminho, nomeSugerido: sugerirNome(caminho, process.platform) }
  })

  ipcMain.handle(CANAIS.adicionarJogo, (_, nome: unknown, executavel: unknown): Resultado => {
    if (typeof nome !== 'string' || typeof executavel !== 'string' || !escolhidos.has(executavel)) {
      return { ok: false, erro: 'Escolha o arquivo do jogo.' }
    }
    return eAvisar(biblioteca.adicionar(nome, executavel))
  })

  ipcMain.handle(CANAIS.renomearJogo, (_, id: unknown, nome: unknown) =>
    eAvisar(biblioteca.renomear(String(id), String(nome)))
  )

  ipcMain.handle(CANAIS.removerJogo, (_, id: unknown): Resultado => {
    if (sessoes.rodando(String(id))) return { ok: false, erro: 'Feche o jogo antes de remover.' }
    return eAvisar(biblioteca.remover(String(id)))
  })

  ipcMain.handle(CANAIS.abrirJogo, (_, id: unknown) => sessoes.abrir(String(id)))

  setInterval(() => sessoes.contarTodas(), INTERVALO_CONTAGEM_MS)
  app.on('before-quit', () => sessoes.contarTodas())
}
