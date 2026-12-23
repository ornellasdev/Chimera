import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  net,
  protocol,
  safeStorage,
  shell,
  type FileFilter
} from 'electron'
import {
  CANAIS,
  PROTOCOLO_CAPA,
  type ContaNaTela,
  type ExecutavelEscolhido,
  type JogoNaTela,
  type Resultado
} from '../compartilhado/api'
import { Biblioteca } from './biblioteca'
import { limparAmbiente, montarComando, sugerirNome } from './comando'
import { Conta, type Cofre } from './conta'
import { Sessoes } from './sessoes'
import {
  encontrarSteam,
  juntarJogosSteam,
  lerJogosSteam,
  maisRecente,
  type JogoSteam,
  type JogoSteamNaLista
} from './steam'

const INTERVALO_CONTAGEM_MS = 60_000
const PREFIXO_STEAM = 'steam:'
const CAPAS_STEAM = 'https://cdn.cloudflare.steamstatic.com/steam/apps'

/** Servidor do Kimera. Fica vazio até ele ser publicado, e o login não aparece sem ele. */
const SERVIDOR = process.env.KIMERA_SERVIDOR ?? ''

/** Usa o cofre de senhas do sistema. Sem ele, a sessão fica só com a proteção do arquivo. */
const cofre: Cofre = {
  async cifrar(texto) {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) return `texto:${texto}`
    return `cofre:${(await safeStorage.encryptStringAsync(texto)).toString('base64')}`
  },
  async decifrar(texto) {
    if (!texto.startsWith('cofre:')) return texto.slice('texto:'.length)
    const cifrado = Buffer.from(texto.slice('cofre:'.length), 'base64')
    return (await safeStorage.decryptStringAsync(cifrado)).result
  }
}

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
  let instalados: JogoSteam[] = []

  const conta = new Conta({
    arquivo: join(app.getPath('userData'), 'conta.json'),
    servidor: SERVIDOR,
    cofre,
    abrirNavegador: (endereco) => shell.openExternal(endereco),
    aoMudar: () => {
      enviar(CANAIS.contaMudou, conta.naTela())
      avisar()
    }
  })

  const jogosSteam = (): JogoSteamNaLista[] =>
    biblioteca.steam.ativa ? juntarJogosSteam(instalados, conta.jogos) : []

  const listar = (): JogoNaTela[] => {
    const { ocultos, abertos } = biblioteca.steam
    return [
      ...biblioteca.listar().map(({ executavel: _, ...jogo }) => ({
        ...jogo,
        origem: 'manual' as const,
        rodando: sessoes.rodando(jogo.id),
        instalado: true,
        capa: null
      })),
      ...jogosSteam()
        .filter((j) => !ocultos.includes(j.appId))
        .map((j) => ({
          id: PREFIXO_STEAM + j.appId,
          origem: 'steam' as const,
          nome: j.nome,
          segundosJogados: j.segundosJogados,
          ultimaVez: maisRecente(j.ultimaVez, abertos[j.appId] ?? null),
          adicionadoEm: '',
          rodando: false,
          instalado: j.instalado,
          // Sem conta, nada é buscado na internet.
          capa: j.capa || conta.conectada ? `${PROTOCOLO_CAPA}://steam/${j.appId}` : null
        }))
    ]
  }

  /** Lê de novo os jogos instalados. Devolve `false` se a Steam não for encontrada. */
  const atualizarSteam = (): boolean => {
    if (!raizSteam || !existsSync(raizSteam)) raizSteam = encontrarSteam()
    try {
      instalados = raizSteam ? lerJogosSteam(raizSteam) : []
    } catch (erro) {
      console.error('Não foi possível ler os jogos da Steam:', erro)
    }
    return raizSteam !== null
  }
  if (biblioteca.steam.ativa) atualizarSteam()

  const buscarSteam = (id: string) =>
    id.startsWith(PREFIXO_STEAM)
      ? jogosSteam().find((j) => j.appId === id.slice(PREFIXO_STEAM.length))
      : undefined

  const abrirSteam = async ({ appId, instalado }: JogoSteamNaLista): Promise<Resultado> => {
    try {
      await shell.openExternal(`steam://${instalado ? 'rungameid' : 'install'}/${appId}`)
    } catch (erro) {
      console.error('Não foi possível chamar a Steam:', erro)
      return { ok: false, erro: 'Não foi possível abrir a Steam.' }
    }
    if (!instalado) return { ok: true }
    return eAvisar(biblioteca.registrarAberturaSteam(appId, new Date()))
  }

  const enviar = (canal: string, dados: unknown) => {
    for (const janela of BrowserWindow.getAllWindows()) {
      if (!janela.isDestroyed()) janela.webContents.send(canal, dados)
    }
  }
  const avisar = () => enviar(CANAIS.jogosMudaram, listar())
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

  ipcMain.handle(CANAIS.importarSteam, async (): Promise<Resultado> => {
    const encontrada = atualizarSteam()
    const atualizada = await conta.atualizar()
    if (!atualizada.ok) return atualizada
    if (instalados.length === 0 && conta.jogos.length === 0) {
      return {
        ok: false,
        erro: encontrada
          ? 'A Steam não tem jogos instalados neste computador.'
          : 'A Steam não foi encontrada neste computador.'
      }
    }
    return eAvisar(biblioteca.ativarSteam())
  })

  // Quem volta para o Kimera pode ter instalado, removido ou jogado algo na Steam.
  app.on('browser-window-focus', () => {
    if (!biblioteca.steam.ativa) return
    const antes = JSON.stringify(instalados)
    atualizarSteam()
    if (JSON.stringify(instalados) !== antes) avisar()
  })

  ipcMain.handle(CANAIS.verConta, (): ContaNaTela => conta.naTela())
  ipcMain.handle(CANAIS.entrar, async (): Promise<Resultado> => {
    const resultado = await conta.entrar()
    if (conta.conectada && !biblioteca.steam.ativa) {
      atualizarSteam()
      return eAvisar(biblioteca.ativarSteam())
    }
    return resultado
  })
  ipcMain.handle(CANAIS.cancelarEntrada, () => conta.cancelar())
  ipcMain.handle(CANAIS.sair, () => conta.sair())
  void conta.carregar().then(() => conta.atualizar())

  protocol.handle(PROTOCOLO_CAPA, async (pedido) => {
    const { hostname, pathname } = new URL(pedido.url)
    const ausente = new Response(null, { status: 404 })
    if (hostname === 'conta') {
      return conta.avatar?.startsWith('https://') ? net.fetch(conta.avatar) : ausente
    }
    const jogo = jogosSteam().find((j) => j.appId === pathname.slice(1))
    if (jogo?.capa) return net.fetch(pathToFileURL(jogo.capa).href)
    if (!jogo || !conta.conectada) return ausente
    return net.fetch(`${CAPAS_STEAM}/${jogo.appId}/library_600x900.jpg`).catch(() => ausente)
  })

  setInterval(() => sessoes.contarTodas(), INTERVALO_CONTAGEM_MS)
  app.on('before-quit', () => sessoes.contarTodas())
}
