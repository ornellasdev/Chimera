import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell, type FileFilter } from 'electron'
import {
  CANAIS,
  PROTOCOLO_CAPA,
  type ExecutavelEscolhido,
  type JogoNaTela,
  type Resultado
} from '../compartilhado/api'
import { Biblioteca } from './biblioteca'
import { limparAmbiente, montarComando, sugerirNome } from './comando'
import { Sessoes } from './sessoes'
import { encontrarSteam, lerJogosSteam, type JogoSteam } from './steam'

const INTERVALO_CONTAGEM_MS = 60_000
const PREFIXO_STEAM = 'steam:'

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

  let raizSteam: string | null = null
  let jogosSteam: JogoSteam[] = []

  const maisRecente = (a: string | null, b: string | undefined) =>
    a && b ? (a > b ? a : b) : (a ?? b ?? null)

  const listar = (): JogoNaTela[] => {
    const { ativa, ocultos, abertos } = biblioteca.steam
    return [
      ...biblioteca.listar().map(({ executavel: _, ...jogo }) => ({
        ...jogo,
        origem: 'manual' as const,
        rodando: sessoes.rodando(jogo.id),
        capa: null
      })),
      ...jogosSteam
        .filter((j) => ativa && !ocultos.includes(j.appId))
        .map((j) => ({
          id: PREFIXO_STEAM + j.appId,
          origem: 'steam' as const,
          nome: j.nome,
          segundosJogados: j.segundosJogados,
          ultimaVez: maisRecente(j.ultimaVez, abertos[j.appId]),
          adicionadoEm: '',
          rodando: false,
          capa: j.capa && `${PROTOCOLO_CAPA}://steam/${j.appId}`
        }))
    ]
  }

  /** Lê de novo os jogos instalados. Devolve `false` se a Steam não for encontrada. */
  const atualizarSteam = (): boolean => {
    if (!raizSteam || !existsSync(raizSteam)) raizSteam = encontrarSteam()
    try {
      jogosSteam = raizSteam ? lerJogosSteam(raizSteam) : []
    } catch (erro) {
      console.error('Não foi possível ler os jogos da Steam:', erro)
    }
    return raizSteam !== null
  }
  if (biblioteca.steam.ativa) atualizarSteam()

  const buscarSteam = (id: string) =>
    id.startsWith(PREFIXO_STEAM)
      ? jogosSteam.find((j) => j.appId === id.slice(PREFIXO_STEAM.length))
      : undefined

  const abrirSteam = async ({ appId }: JogoSteam): Promise<Resultado> => {
    try {
      await shell.openExternal(`steam://rungameid/${appId}`)
    } catch (erro) {
      console.error('Não foi possível chamar a Steam:', erro)
      return { ok: false, erro: 'Não foi possível abrir a Steam.' }
    }
    return eAvisar(biblioteca.registrarAberturaSteam(appId, new Date()))
  }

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
    const steam = buscarSteam(String(id))
    if (steam) return eAvisar(biblioteca.ocultarSteam(steam.appId))
    if (sessoes.rodando(String(id))) return { ok: false, erro: 'Feche o jogo antes de remover.' }
    return eAvisar(biblioteca.remover(String(id)))
  })

  ipcMain.handle(CANAIS.abrirJogo, (_, id: unknown) => {
    const steam = buscarSteam(String(id))
    return steam ? abrirSteam(steam) : sessoes.abrir(String(id))
  })

  ipcMain.handle(CANAIS.importarSteam, (): Resultado => {
    if (!atualizarSteam()) {
      return { ok: false, erro: 'A Steam não foi encontrada neste computador.' }
    }
    if (jogosSteam.length === 0) {
      return { ok: false, erro: 'A Steam não tem jogos instalados neste computador.' }
    }
    return eAvisar(biblioteca.ativarSteam())
  })

  // Quem volta para o Chimera pode ter instalado, removido ou jogado algo na Steam.
  app.on('browser-window-focus', () => {
    if (!biblioteca.steam.ativa) return
    const antes = JSON.stringify(jogosSteam)
    atualizarSteam()
    if (JSON.stringify(jogosSteam) !== antes) avisar()
  })

  protocol.handle(PROTOCOLO_CAPA, (pedido) => {
    const appId = new URL(pedido.url).pathname.slice(1)
    const capa = jogosSteam.find((j) => j.appId === appId)?.capa
    return capa ? net.fetch(pathToFileURL(capa).href) : new Response(null, { status: 404 })
  })

  setInterval(() => sessoes.contarTodas(), INTERVALO_CONTAGEM_MS)
  app.on('before-quit', () => sessoes.contarTodas())
}
