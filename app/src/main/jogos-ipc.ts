import { spawn } from 'node:child_process'
import { accessSync, chmodSync, constants, existsSync, statSync } from 'node:fs'
import { homedir, hostname, userInfo } from 'node:os'
import { dirname, join, parse } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  app,
  clipboard,
  dialog,
  net,
  Notification,
  powerMonitor,
  protocol,
  safeStorage,
  shell,
  type FileFilter
} from 'electron'
import {
  ACOES_DA_VOZ,
  ACOES_DA_ADMINISTRACAO,
  ACOES_DA_PROTECAO,
  ACOES_DAS_PARTIDAS,
  ACOES_DA_PAGINA,
  ACOES_DO_RETRO,
  ACOES_DOS_ANEXOS,
  ACOES_DOS_MODS,
  ACOES_DOS_PERFIS,
  ACOES_DOS_SAVES,
  ACOES_DOS_SERVIDORES,
  CANAIS,
  PROTOCOLO_CAPA,
  PROVEDORES,
  type AmigosNaTela,
  type Carregamento,
  type ComoAbrir,
  type ConquistaFeita,
  type ContaNaTela,
  type EmuladorNaTela,
  type ExecutavelEscolhido,
  type Jogo,
  type JogoNaTela,
  type MensagemNova,
  type PartidaNaTela,
  type PastaDeJogo,
  type Provedor,
  type Resultado,
  type ResultadoConquistas,
  type ResultadoLogin
} from '../compartilhado/api'
import { resumir } from '../compartilhado/anexos'
import { ACOES_DO_OVERLAY } from '../compartilhado/overlay'
import { enderecoDaMusica, type Musica } from '../compartilhado/musica'
import { partidasNoTexto } from '../compartilhado/partida'
import { contagem, ID_DE_LOJA, temProgresso } from '../compartilhado/progresso'
import { procurarProgramas } from './achados'
import { Administracao } from './administracao'
import { enderecoDoIconeDoPerfil, PerfisDosAmigos } from './perfis'
import { Protecao } from './protecao'
import { Amigos, capaDoAmigo, type JogoAberto } from './amigos'
import { arquivoDaConta } from './arquivo-da-conta'
import { Anexos } from './anexos'
import { avisarPedido, fecharAvisosDeAmizade } from './avisos-de-amizade'
import { avisarConquista, fecharAvisosDeConquista } from './avisos-de-conquista'
import { avisarPartida, avisoDoConvite, avisoDoLembrete, fecharAvisosDePartida } from './avisos-de-partida'
import { atender } from './canais'
import { Conversas } from './conversas'
import { Biblioteca } from './biblioteca'
import { Colecao } from './colecao'
import { limparAmbiente, montarComando, sugerirNome, type Comando } from './comando'
import { Conta, type Cofre } from './conta'
import { lerEmuladorAberto } from './emulador-aberto'
import { comRom, descreverEmulador, procurarEmuladores } from './emuladores'
import { descobrirSistema, ehDeWindows, montarComandoLinux, prefixoDoJogo, procurarFerramentas } from './linux'
import { enderecoDoIcone, LojaSteam } from './loja-steam'
import { lerJogosDasLojas, type JogoBattleNet, type JogoEpic, type JogoLoja } from './lojas'
import { Mods } from './mods/mods'
import { Pagina } from './pagina'
import { Catalogo, type JogoInstalado } from './saves/lugares'
import { enderecoDaImagem, Retro, type ResumoDaPartida } from './retro'
import { guardarRetroEm } from './retro-guardado'
import { Saves } from './saves/saves'
import { Partidas } from './partidas'
import { jogoComLeitor, lerConquistasDoSave } from './conquistas-do-save'
import { Progresso, type JogoContado } from './progresso'
import { procurar, type ArquivoDeSave } from './saves/arquivos'
import { VigiaDoSave } from './vigia-do-save'
import { Servidores } from './servidores'
import { Voz } from './voz'
import { enviarAPrincipal as enviar, janelaPrincipal, mostrarKymera } from './janela-principal'
import { Medidor } from './overlay/desempenho'
import { Janelas } from './overlay/janelas'
import { MangoHud } from './overlay/mangohud'
import { Overlay } from './overlay/overlay'
import { JanelasDeFora } from './overlay/processo'
import { acompanharAbertos, PorFora } from './por-fora'
import { Sessoes } from './sessoes'
import {
  encontrarSteam,
  juntarJogosSteam,
  lerJogosSteam,
  maisRecente,
  ultimaConta,
  type JogoSteam,
  type JogoSteamNaLista
} from './steam'
import { Spotify } from './spotify'
import { lerJogoAbertoNaSteam } from './steam-aberto'
import { continuaNaPasta } from './vigia'
import lugaresDosSaves from '../../dados/lugares-dos-saves.json?asset'
import { t } from '../compartilhado/idioma'
import { traduzirMensagem } from '../compartilhado/mensagens'

const INTERVALO_CONTAGEM_MS = 60_000
const INTERVALO_STEAM_MS = 20_000
const INTERVALO_EMULADOR_MS = 20_000
/** Tempo sem mexer no computador até aparecer como ausente. */
const AUSENTE_SEGUNDOS = 10 * 60
/** O máximo que o Kymera espera pelo servidor ao fechar. */
const ESPERA_AO_FECHAR_MS = 1500
/** O resto da mensagem a pessoa lê no Kymera. */
const LETRAS_NO_AVISO = 200
const ESPERA_DOS_SAVES_MS = 10_000
const PREFIXO_STEAM = 'steam:'
/** As capturas, os vídeos e as capas dos mods. A interface não pode pedir mais nada por aqui. */
const VIDEOS_STEAM = 'https://video.akamai.steamstatic.com/store_trailers/'
const IMAGENS_DA_LOJA = /^https:\/\/([a-z0-9-]+\.)*(steamstatic\.com|images\.steamusercontent\.com)\//
const IMAGENS_STEAM = 'https://cdn.cloudflare.steamstatic.com/steam/apps'

/** Servidor do Kymera. Com a variável vazia, o login não aparece. */
const SERVIDOR = process.env.KYMERA_SERVIDOR ?? 'https://kymera.ornsoft.com.br/api'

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

const filtros = (): FileFilter[] =>
  process.platform === 'win32' ? [{ name: t('Programas'), extensions: ['exe'] }] : []

function comandoDoPrograma(executavel: string, mangohud: string | null): Comando {
  if (process.platform !== 'linux') return montarComando(executavel, process.platform)
  // O modo de desempenho abre qualquer arquivo sem avisar da falha, então a permissão é vista antes.
  if (!ehDeWindows(executavel)) accessSync(executavel, constants.X_OK)
  return montarComandoLinux(executavel, procurarFerramentas(limparAmbiente(process.env)), mangohud)
}

function abrirJogoAdicionado({ executavel, emulador, nucleo }: Jogo, mangohud: string | null) {
  const conferir = (arquivo: string, code: string) => {
    if (!existsSync(arquivo)) throw Object.assign(new Error('Arquivo ausente'), { code })
  }
  conferir(executavel, 'ENOENT')
  if (!emulador) return iniciarProcesso(comandoDoPrograma(executavel, mangohud))
  conferir(emulador, 'SEM_EMULADOR')
  return iniciarProcesso(
    comRom(comandoDoPrograma(emulador, mangohud), { emulador, rom: executavel, nucleo }, process.platform)
  )
}

/** O que vem de um arquivo compactado pode perder a permissão de ser executado. */
function permitirExecutar(executavel: string): void {
  if (process.platform !== 'linux' || ehDeWindows(executavel)) return
  try {
    accessSync(executavel, constants.X_OK)
  } catch {
    try {
      chmodSync(executavel, statSync(executavel).mode | 0o100)
    } catch (erro) {
      console.error('Não foi possível dar a permissão ao jogo:', erro)
    }
  }
}

function iniciarProcesso({ programa, argumentos, pasta, literal, ambiente }: Comando) {
  const processo = spawn(programa, argumentos, {
    cwd: pasta,
    env: { ...limparAmbiente(process.env), ...ambiente },
    detached: true,
    windowsVerbatimArguments: literal ?? false,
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

interface Jogos {
  algumAberto(): boolean
  /** Abre a partida de um link, agora ou quando a pessoa entrar na conta. */
  abrirPartida(codigo: string): void
  /** O que aparece por cima do jogo. */
  overlay: Overlay
  /** O overlay e o que vem da Steam estavam no idioma anterior. */
  idiomaMudou(): void
  /** Avisa os amigos de que o Kymera vai fechar. Demora pouco mesmo sem internet. */
  despedir(): Promise<void>
}

export function registrarJogos(): Jogos {
  const arquivo = (nome: string, conta: string | null) => arquivoDaConta(app.getPath('userData'), nome, conta)
  const biblioteca = new Biblioteca(arquivo('biblioteca', null))
  /** Só entram na biblioteca arquivos que a pessoa escolheu na janela do sistema. */
  const escolhidos = new Set<string>()

  const lojaSteam = new LojaSteam((url, opcoes) => net.fetch(url, opcoes))
  let raizSteam: string | null = null
  let instalados: JogoSteam[] = []
  /** Jogo que a Steam está rodando neste computador. */
  let abertoNaSteam: string | null = null
  let jogosDasLojas: JogoLoja[] = []

  let contaAberta: string | null = null
  let limparSessao: (() => void) | null = null
  const conta = new Conta({
    arquivo: join(app.getPath('userData'), 'conta.json'),
    servidor: SERVIDOR,
    cofre,
    abrirNavegador: (endereco) => shell.openExternal(endereco),
    buscar: (url, opcoes) => net.fetch(url, opcoes),
    aoReceberJogos: () => void atualizarConquistas(),
    aoMudar: () => {
      const anterior = contaAberta
      contaAberta = conta.id
      if (anterior !== null && (!conta.conectada || anterior !== conta.id)) limparSessao?.()
      trocarBiblioteca()
      enviar(CANAIS.contaMudou, conta.naTela())
      amigos.ligar(conta.conectada)
      conversas.ligar(conta.conectada)
      servidores.ligar(conta.conectada)
      partidas.ligar(conta.conectada)
      void saves.usarConta().then(comecarSaves)
      abrirRetro()
      avisar()
      // A coleção só aparece com a conta aberta.
      enviar(CANAIS.colecaoMudou, verColecao())
    }
  })

  const jogoAberto = (): JogoAberto | null => {
    const id = sessoes.atual ?? (abertoNaSteam && PREFIXO_STEAM + abertoNaSteam)
    // O jogo oculto da biblioteca também não aparece para os amigos.
    const jogo = listar().find((j) => j.id === id)
    if (jogo) return { nome: jogo.nome, appId: jogo.origem === 'steam' ? abertoNaSteam : null }
    return retro.jogoAberto ? { nome: retro.jogoAberto, appId: null } : null
  }

  const spotify = new Spotify(() => amigos.musicaMudou())
  const amigos = new Amigos({
    arquivo: () => arquivo('amigos', conta.id),
    pedir: (metodo, caminho, corpo) => conta.pedirComSessao(metodo, caminho, corpo),
    jogoAberto,
    spotify,
    longe: () => powerMonitor.getSystemIdleTime() >= AUSENTE_SEGUNDOS,
    emUso: () => janelaPrincipal()?.isFocused() ?? false,
    aoMudar: () => enviar(CANAIS.amigosMudaram, amigos.naTela()),
    aoReceberPedido: (pessoa) => {
      enviar(CANAIS.pedidoChegou, pessoa.nome)
      avisarPedido(pessoa, overlay, () => enviar(CANAIS.abrirAmigos))
    }
  })

  /** Sem guardar o aviso, o Electron pode descartá-lo antes do clique. */
  let aviso: Notification | null = null
  const anexos = new Anexos({
    pedir: (metodo, caminho, corpo) => conta.pedirComSessao(metodo, caminho, corpo),
    buscar: (url, opcoes) => net.fetch(url, opcoes),
    aoMudar: (novos) => enviar(CANAIS.anexosMudaram, novos)
  })
  const conversas = new Conversas({
    pedir: (metodo, caminho, corpo) => conta.pedirComSessao(metodo, caminho, corpo),
    aoOuvir: (aviso) => {
      if (aviso.tipo === 'amigos') {
        amigos.buscarDeNovo()
        // Sem a amizade, a conversa some.
        return void conversas.buscar()
      }
      servidores.ouvir(aviso)
      voz.ouvirAviso(aviso)
      partidas.ouvir(aviso)
    },
    aoConectar: () => {
      amigos.buscarDeNovo()
      servidores.conectou()
      partidas.conectou()
    },
    aoSaberAnexos: (recursos) => anexos.receber(recursos),
    aoMudar: (lista) => enviar(CANAIS.conversasMudaram, lista),
    aoReceber: async ({ amigo, nome, ultima }) => {
      // Quem está com o Kymera na frente vê a contagem na própria tela.
      if (janelaPrincipal()?.isFocused() || !Notification.isSupported()) return
      const [codigo] = partidasNoTexto(ultima.texto)
      const convite = codigo ? await partidas.ver(codigo) : null
      // Um convite cancelado enquanto chegava vira uma mensagem comum.
      if (convite?.ok) {
        const { codigo } = convite.partida
        const participar = async () => {
          // Sem vaga ou sem internet, a pessoa vê o motivo na partida.
          if (!(await partidas.responder(codigo, true)).ok) mostrarPartida(codigo)
        }
        return avisarPartida(
          {
            ...avisoDoConvite(nome, convite.partida),
            acao: { nome: t('Participar'), fazer: () => void participar() },
            aoAbrir: () => abrirPartida(codigo)
          },
          overlay
        )
      }
      aviso?.close()
      aviso = new Notification({ title: nome, body: resumir(ultima).slice(0, LETRAS_NO_AVISO) })
      aviso.on('click', () => {
        const janela = janelaPrincipal()
        if (janela?.isMinimized()) janela.restore()
        janela?.focus()
        enviar(CANAIS.abrirConversa, amigo)
      })
      aviso.show()
    }
  })

  /** Fotos das pessoas dos servidores. A interface só conhece o id de cada uma. */
  const fotos = new Map<string, string>()
  const foto = (pessoa: string, avatar: string) => {
    fotos.set(pessoa, avatar)
    // O fim muda junto com a foto, para a interface não mostrar a antiga.
    return `${PROTOCOLO_CAPA}://membro/${pessoa}/${encodeURIComponent(avatar.split('/').pop()!)}`
  }
  const voz = new Voz({
    pedir: (metodo, caminho, corpo) => conta.pedirComSessao(metodo, caminho, corpo),
    aoMudar: (estado) => enviar(CANAIS.vozMudou, estado),
    aoAvisar: (aviso) => enviar(CANAIS.vozAvisou, aviso),
    foto
  })
  const servidores: Servidores = new Servidores({
    pedir: (metodo, caminho, corpo) => conta.pedirComSessao(metodo, caminho, corpo),
    aoMudar: (lista) => enviar(CANAIS.servidoresMudaram, lista),
    aoMudarCanal: (canal) => enviar(CANAIS.canalMudou, canal),
    seguir: (canais) => conversas.seguir(canais),
    voz,
    foto,
    capa: capaDoAmigo
  })

  /** Os jogos das partidas, dos jogos em comum e do perfil dos amigos podem não estar na biblioteca da pessoa. */
  const jogosDePartidas = new Set<string>()
  const imagensDeFora = (appId: string) => {
    jogosDePartidas.add(appId)
    return { capa: `${PROTOCOLO_CAPA}://capa-de-partida/${appId}`, arte: `${PROTOCOLO_CAPA}://arte-de-partida/${appId}` }
  }
  const partidas = new Partidas({
    pedir: (metodo, caminho, corpo) => conta.pedirComSessao(metodo, caminho, corpo),
    aoMudar: (lista) => enviar(CANAIS.partidasMudaram, lista),
    aoMudarPartida: (codigo) => enviar(CANAIS.partidaMudou, codigo),
    jogos: () =>
      listar().map(({ id, origem, nome }) => ({ nome, appId: origem === 'steam' ? id.slice(PREFIXO_STEAM.length) : null })),
    imagens: imagensDeFora,
    foto,
    aoLembrar: (partida: PartidaNaTela) =>
      avisarPartida({ ...avisoDoLembrete(partida), aoAbrir: () => abrirPartida(partida.codigo) }, overlay)
  })
  /** A partida que a pessoa quer ver. Espera a interface pedir, porque ela pode ainda não ter aberto. */
  let partidaAberta: string | null = null
  const abrirPartida = (codigo: string) => {
    partidaAberta = codigo
    enviar(CANAIS.partidaChegou, null)
  }
  const mostrarPartida = (codigo: string) => {
    mostrarKymera()
    abrirPartida(codigo)
  }

  const administracao = new Administracao({
    pedir: (metodo, caminho, corpo) => conta.pedirComSessao(metodo, caminho, corpo),
    foto
  })

  const perfis = new PerfisDosAmigos({
    pedir: (metodo, caminho, corpo) => conta.pedirComSessao(metodo, caminho, corpo),
    imagens: imagensDeFora,
    icone: (caminho) => `${PROTOCOLO_CAPA}://icone-de-amigo/${caminho}`,
    celular: false
  })

  const protecao = new Protecao({
    pedir: (metodo, caminho, corpo) => conta.pedirComSessao(metodo, caminho, corpo),
    foto,
    aoMudarBloqueios: () => {
      amigos.buscarDeNovo()
      void conversas.buscar()
      servidores.conectou()
    }
  })

  const colecao = new Colecao({
    arquivo: join(app.getPath('userData'), 'conquistas.json'),
    listar: (appId) => conta.listarConquistas(appId),
    raridades: (appId) => lojaSteam.raridades(appId),
    aoMudar: () => enviar(CANAIS.colecaoMudou, verColecao())
  })

  /** Sem guardar o aviso, o Electron pode descartá-lo antes do clique. */
  let avisoDoRetro: Notification | null = null
  /** Um aviso só, no fim: durante o jogo, o emulador já mostra cada conquista. */
  const contarPartida = ({ quantas, jogo }: ResumoDaPartida) => {
    if (janelaPrincipal()?.isFocused() || !Notification.isSupported()) return
    avisoDoRetro?.close()
    avisoDoRetro = new Notification({
      title: quantas === 1 ? t('Você fez 1 conquista') : t('Você fez {quantas} conquistas', { quantas }),
      body: jogo ?? 'RetroAchievements'
    })
    avisoDoRetro.on('click', mostrarKymera)
    avisoDoRetro.show()
  }
  const retro: Retro = new Retro({
    versao: app.getVersion(),
    buscar: (url, opcoes) => net.fetch(url, opcoes),
    abrir: (endereco) => shell.openExternal(endereco),
    imagem: (caminho) => `${PROTOCOLO_CAPA}://retro${caminho}`,
    endereco: process.env.KYMERA_RETRO || undefined,
    ...(SERVIDOR && { conta: (metodo, caminho, corpo) => conta.pedirComSessao(metodo, caminho, corpo) }),
    aoMudar: (estado) => {
      enviar(CANAIS.retroMudou, estado)
      // Os jogos de emulador da biblioteca mostram estas conquistas.
      avisar()
      enviar(CANAIS.colecaoMudou, verColecao())
      amigos.algoMudou()
    },
    aoTerminarPartida: contarPartida
  })
  const abrirRetro = () => {
    // Sem servidor, o Kymera funciona sem conta.
    const ninguem = SERVIDOR !== '' && !conta.conectada
    void retro.usar(
      ninguem ? null : (conta.id ?? 'sem-conta'),
      ninguem ? null : guardarRetroEm(arquivo('retro', conta.id), cofre)
    )
  }

  /** Jogos deste computador, com as pastas em que os saves podem estar. */
  const instaladosAqui = (): JogoInstalado[] => {
    const ambiente = limparAmbiente(process.env)
    const ferramentas = procurarFerramentas(ambiente)
    const linux = process.platform === 'linux'
    return [
      ...jogosSteam()
        .filter((j) => j.instalado && !biblioteca.steam.ocultos.includes(j.appId))
        .map(({ appId, nome, pasta, prefixo }) => ({
          id: PREFIXO_STEAM + appId,
          origem: 'steam' as const,
          nome,
          pasta,
          prefixo: linux ? prefixo : null
        })),
      ...(biblioteca.lojas.ativa ? jogosDasLojas : [])
        .filter((j) => !biblioteca.lojas.ocultos.includes(j.id))
        .map((j) => ({ id: j.id, origem: j.origem, nome: j.nome, pasta: j.pasta, prefixo: 'prefixo' in j ? j.prefixo : null })),
      ...biblioteca.listar().map(({ id, nome, executavel, tipo }) => ({
        id,
        origem: tipo === 'emulador' ? ('emulador' as const) : ('manual' as const),
        nome,
        pasta: dirname(executavel),
        executavel,
        prefixo: linux && tipo !== 'emulador' ? prefixoDoJogo(executavel, ferramentas, ambiente) : null
      }))
    ]
  }

  const catalogo = new Catalogo(lugaresDosSaves)
  const saves = new Saves({
    arquivo: () => (conta.id ? arquivo('saves', conta.id) : null),
    cofre,
    catalogo,
    sistema: {
      plataforma: process.platform,
      casa: homedir(),
      usuario: userInfo().username,
      documentos: app.getPath('documents'),
      ambiente: process.env
    },
    nomeDoComputador: hostname(),
    reservas: join(app.getPath('userData'), 'saves-anteriores'),
    jogos: instaladosAqui,
    raizDaSteam: () => raizSteam,
    steamId: () => steamIdDosSaves(),
    rodando: (id) => rodandoAgora(id),
    conta,
    enderecoDoDrive: process.env.KYMERA_DRIVE || undefined,
    buscar: (url, opcoes) => net.fetch(url, opcoes),
    escolherPasta: async () => {
      const janela = janelaPrincipal()
      if (!janela) return null
      const { filePaths } = await dialog.showOpenDialog(janela, {
        title: t('Escolher a pasta do save'),
        properties: ['openDirectory', 'showHiddenFiles']
      })
      return filePaths[0] ?? null
    },
    aoMudar: (estado) => {
      enviar(CANAIS.savesMudaram, estado)
      // Ao abrir o Kymera, ao entrar na conta e quando a pessoa liga o Drive.
      const drive = estado.drive === 'ligado' ? conta.id : null
      if (drive === driveDe) return
      driveDe = drive
      if (drive) void progresso.sincronizar()
    },
    aoNaoGuardar: ({ nome, erro, duvida }) => {
      if (!Notification.isSupported()) return
      avisoDoSave?.close()
      avisoDoSave = new Notification({
        title: t('O save de {nome} não foi guardado', { nome }),
        body: erro
          ? traduzirMensagem(erro)
          : duvida
            ? t('O Kymera achou pastas em que o save pode estar. Clique para dizer qual é.')
            : t('O Kymera não achou a pasta do save. Clique para escolher.')
      })
      avisoDoSave.on('click', () => {
        mostrarKymera()
        enviar(CANAIS.abrirSaves)
      })
      avisoDoSave.show()
    }
  })
  /** Sem guardar o aviso, o Electron pode descartá-lo antes do clique. */
  let avisoDoSave: Notification | null = null
  /** Conta com o Drive ligado agora. */
  let driveDe: string | null = null

  const jogosContados = (): JogoContado[] => [
    ...biblioteca
      .listar()
      .filter((j) => j.tipo !== 'emulador')
      .map(({ id, nome, segundosJogados, ultimaVez }) => ({ id, nome, origem: 'manual' as const, segundosJogados, ultimaVez })),
    ...jogosDasLojas
      .filter((j) => lojaNaBiblioteca(j.id))
      .map(({ id, nome, origem }) => ({
        id,
        nome,
        origem,
        segundosJogados: biblioteca.lojas.uso[id]?.segundosJogados ?? 0,
        ultimaVez: biblioteca.lojas.uso[id]?.ultimaVez ?? null
      }))
  ]
  const lojaNaBiblioteca = (id: string) => biblioteca.lojas.ativa && !biblioteca.lojas.ocultos.includes(id)
  const progresso: Progresso = new Progresso({
    arquivo: arquivo('progresso', null),
    jogos: jogosContados,
    naBiblioteca: (id) => (ID_DE_LOJA.test(id) ? lojaNaBiblioteca(id) : biblioteca.buscar(id) !== undefined),
    comDrive: (fazer) => saves.comDrive(fazer),
    aoMudar: () => {
      enviar(CANAIS.jogosMudaram, listar())
      enviar(CANAIS.colecaoMudou, verColecao())
    },
    aoDesbloquear: (conquista, jogo) => avisarConquista(conquista, jogo, overlay)
  })
  /** O endereço que a interface consegue abrir. */
  const midia = (endereco: string) =>
    endereco.startsWith(VIDEOS_STEAM)
      ? `${PROTOCOLO_CAPA}://video/${endereco.slice(VIDEOS_STEAM.length)}`
      : `${PROTOCOLO_CAPA}://loja/${encodeURIComponent(endereco)}`

  const steamIdDosSaves = () => conta.steamId ?? (raizSteam && ultimaConta(raizSteam)) ?? null
  /** Confere no save o que a pessoa já fez em um jogo de fora da Steam. */
  const conferirSave = async (
    id: string,
    appId: string,
    arquivos: ArquivoDeSave[],
    buscar = (qual: string) => lojaSteam.conquistas(qual),
    sempre = false
  ) => {
    const de = dono
    const provadas = await lerConquistasDoSave(appId, arquivos)
    const antes = progresso.total(id)?.doSave
    // A lista da Steam só é pedida se houver algo novo, ou se alguém for vê-la.
    if (!provadas || (!sempre && antes && [...provadas].every((c) => c in antes.feitas))) return
    const publicadas = await buscar(appId)
    // A pessoa pode ter trocado de conta durante a consulta.
    if (de === dono) progresso.receberDoSave(id, appId, publicadas, provadas, new Date())
  }
  const vigiaDoSave = new VigiaDoSave({
    steamId: steamIdDosSaves,
    aoMudar: async ({ id, chave }, arquivos) => {
      const appId = jogoComLeitor(chave)
      if (appId && conta.conectada) await conferirSave(id, appId, arquivos)
    }
  })
  /** Lê os saves que mudaram e, com um jogo aberto, continua de olho neles. */
  const lerSaves = () => {
    const contados = new Set(conta.conectada ? jogosContados().map((j) => j.id) : [])
    return vigiaDoSave.vigiar(
      contados.size > 0 ? saves.onde((id, chave) => contados.has(id) && jogoComLeitor(chave) !== null) : [],
      Boolean(sessoes.atual || abertoNaSteam)
    )
  }

  /** Só depois de a biblioteca da conta estar aberta, para os jogos dela já estarem na lista. */
  let savesDe: string | null = null
  let esperaSaves: NodeJS.Timeout | undefined
  const comecarSaves = () => {
    if (conta.id === savesDe) return
    savesDe = conta.id
    clearTimeout(esperaSaves)
    vigiaDoSave.esquecer()
    const idDaConta = conta.id
    // O Kymera acabou de abrir, e as listas das lojas ainda estão chegando.
    if (idDaConta) {
      esperaSaves = setTimeout(() => {
        if (conta.id !== idDaConta) return
        void saves.comecar()
        void lerSaves()
      }, ESPERA_DOS_SAVES_MS)
    }
  }

  const rodandoAgora = async (id: string) =>
    sessoes.rodando(id) || id === PREFIXO_STEAM + (await lerJogoAbertoNaSteam())

  const pagina = new Pagina({
    loja: lojaSteam,
    pedir: (metodo, caminho, corpo) => conta.pedirComSessao(metodo, caminho, corpo),
    achar: (id) => {
      const jogo = listar().find((j) => j.id === id)
      if (!jogo) return null
      const daqui = instaladosAqui().find((j) => j.id === id)
      return { nome: jogo.nome, appId: buscarSteam(id)?.appId ?? (daqui ? catalogo.naSteam(daqui) : null) }
    },
    abrir: (endereco) => shell.openExternal(endereco),
    noProgramaDaSteam: () => raizSteam !== null,
    midia,
    doSave: async (id, buscar) => {
      const [save] = saves.onde((qual, chave) => qual === id && jogoComLeitor(chave) !== null)
      const appId = save && jogoComLeitor(save.chave)
      if (!appId) return null
      await conferirSave(id, appId, await procurar(save.lugares, steamIdDosSaves()), buscar, true)
      return progresso.total(id)?.doSave ?? { appId, total: 0, feitas: {} }
    },
    foto
  })

  const mods = new Mods({
    dados: app.getPath('userData'),
    // Em um jogo de emulador, a pasta seria a do emulador, que vale para todos os jogos dele.
    pastaDoJogo: (id) => instaladosAqui().find((j) => j.id === id && j.origem !== 'emulador')?.pasta ?? null,
    rodando: rodandoAgora,
    escolherZip: async () => {
      const janela = janelaPrincipal()
      if (!janela) return null
      const { filePaths } = await dialog.showOpenDialog(janela, {
        title: t('Escolher o .zip do mod'),
        properties: ['openFile'],
        filters: [{ name: t('Arquivos .zip'), extensions: ['zip'] }]
      })
      return filePaths[0] ?? null
    },
    escolherPasta: async (title, defaultPath) => {
      const janela = janelaPrincipal()
      if (!janela) return null
      const { filePaths } = await dialog.showOpenDialog(janela, { title, defaultPath, properties: ['openDirectory'] })
      return filePaths[0] ?? null
    }
  })

  const verColecao = (): ConquistaFeita[] => [
    ...(conta.conectada ? jogosSteam() : []).flatMap(({ appId }) =>
      colecao.doJogo(appId).map((c) => ({
        ...c,
        jogo: PREFIXO_STEAM + appId,
        // O nome do arquivo identifica o ícone sem mostrar o endereço à interface.
        icone: c.icone && `${PROTOCOLO_CAPA}://feita/${appId}/${c.icone.split('/').pop()}`
      }))
    ),
    // Sem ninguém na conta, nada de quem saiu aparece.
    ...(SERVIDOR && !conta.conectada ? [] : progresso.colecao().map((c) => ({ ...c, icone: c.icone && midia(c.icone) }))),
    ...retro.colecao(
      SERVIDOR && !conta.conectada ? [] : biblioteca.listar().filter((j) => j.tipo === 'emulador')
    )
  ]

  let carregamento: Carregamento | null = null
  const mudarCarregamento = (novo: Carregamento | null) => {
    carregamento = novo
    enviar(CANAIS.carregamentoMudou, novo)
  }
  /** Busca de conquistas em andamento. Quem entra ou muda de login começa outra. */
  let busca: object | null = null
  const pararBusca = () => {
    if (!busca) return
    busca = null
    mudarCarregamento(null)
  }
  /** As contagens primeiro, porque são elas que dizem quais jogos têm conquistas novas. */
  const atualizarConquistas = async () => {
    if (busca) return
    const esta = (busca = {})
    const mostrar = (etapa: Carregamento['etapa']) => (feitos: number, total: number) => {
      if (busca === esta && total > 0) mudarCarregamento({ etapa, feitos, total })
    }
    await conta.atualizarConquistas(mostrar('contagem'))
    if (busca !== esta) return
    const jogos = [...conta.jogos].sort((a, b) => b.minutosJogados - a.minutosJogados)
    await colecao.sincronizar(
      jogos.map(({ appId }) => ({ appId, feitas: conta.conquistas(appId)?.feitas ?? 0 })),
      mostrar('detalhes')
    )
    if (busca === esta) pararBusca()
  }

  const jogosSteam = (): JogoSteamNaLista[] =>
    biblioteca.steam.ativa ? juntarJogosSteam(instalados, conta.jogos) : []

  const listar = (): JogoNaTela[] => {
    // Sem ninguém na conta, os jogos de quem saiu não aparecem.
    if (SERVIDOR && !conta.conectada) return []
    const { ocultos, abertos } = biblioteca.steam
    const favoritos = new Set(biblioteca.favoritos)
    /** O tempo soma o dos outros computadores da pessoa. */
    const comProgresso = <J extends { id: string; segundosJogados: number; ultimaVez: string | null }>(jogo: J) => {
      const total = progresso.total(jogo.id)
      return {
        ...jogo,
        segundosJogados: total?.segundos ?? jogo.segundosJogados,
        ultimaVez: maisRecente(jogo.ultimaVez, total?.ultimaVez ?? null),
        conquistas: contagem(total)
      }
    }
    const jogos: Omit<JogoNaTela, 'favorito'>[] = [
      ...biblioteca.listar()
        .map(({ executavel: _, emulador: _e, nucleo: _n, tipo, ...jogo }) => ({
          ...jogo,
          origem: tipo === 'emulador' ? tipo : ('manual' as const),
          rodando: sessoes.rodando(jogo.id),
          instalado: true,
          capa: null,
          arte: null,
          conquistas: tipo === 'emulador' ? retro.contagem(jogo.nome) : null
        }))
        .map((jogo) => (temProgresso(jogo.origem) ? comProgresso(jogo) : jogo)),
      ...jogosSteam()
        .filter((j) => !ocultos.includes(j.appId))
        .map((j) => ({
          id: PREFIXO_STEAM + j.appId,
          origem: 'steam' as const,
          nome: j.nome,
          segundosJogados: j.segundosJogados,
          ultimaVez: maisRecente(j.ultimaVez, abertos[j.appId] ?? null),
          adicionadoEm: '',
          rodando: j.appId === abertoNaSteam,
          instalado: j.instalado,
          // Sem conta, nada é buscado na internet.
          capa: j.capa || conta.conectada ? `${PROTOCOLO_CAPA}://steam/${j.appId}` : null,
          arte: j.arte || conta.conectada ? `${PROTOCOLO_CAPA}://arte/${j.appId}` : null,
          conquistas: conta.conquistas(j.appId)
        })),
      ...(biblioteca.lojas.ativa ? jogosDasLojas : [])
        .filter((j) => !biblioteca.lojas.ocultos.includes(j.id))
        .map(({ id, origem, nome }) => ({
          id,
          origem,
          nome,
          segundosJogados: biblioteca.lojas.uso[id]?.segundosJogados ?? 0,
          ultimaVez: biblioteca.lojas.uso[id]?.ultimaVez ?? null,
          adicionadoEm: '',
          rodando: sessoes.rodando(id),
          instalado: true,
          capa: null,
          arte: null
        }))
        .map(comProgresso)
    ]
    return jogos.map((j) => ({ ...j, favorito: favoritos.has(j.id) }))
  }

  /** Lê de novo os jogos instalados. Devolve `false` se a Steam não for encontrada. */
  const atualizarSteam = (): boolean => {
    if (!raizSteam || !existsSync(raizSteam)) raizSteam = encontrarSteam()
    try {
      instalados = raizSteam ? lerJogosSteam(raizSteam, conta.steamId ?? undefined) : []
    } catch (erro) {
      console.error('Não foi possível ler os jogos da Steam:', erro)
    }
    return raizSteam !== null
  }
  if (biblioteca.steam.ativa) atualizarSteam()

  /** Conta dona da biblioteca aberta. Continua a mesma depois de sair, até alguém entrar. */
  let dono: string | null = null
  const trocarBiblioteca = () => {
    if (!conta.id || conta.id === dono) return
    // O tempo do jogo que ficou aberto é de quem o abriu.
    if (dono) sessoes.esquecer()
    dono = conta.id
    biblioteca.usar(arquivo('biblioteca', dono))
    progresso.usar(arquivo('progresso', dono))
    if (biblioteca.steam.ativa) atualizarSteam()
    if (biblioteca.lojas.ativa) void atualizarLojas().then((mudou) => mudou && avisar())
  }

  /** Lê de novo os jogos da Epic, da GOG e do Battle.net. Devolve `true` se algo mudou. */
  const atualizarLojas = async (): Promise<boolean> => {
    const antes = JSON.stringify(jogosDasLojas)
    try {
      jogosDasLojas = await lerJogosDasLojas()
    } catch (erro) {
      console.error('Não foi possível ler os jogos das lojas:', erro)
    }
    progresso.conferir()
    return JSON.stringify(jogosDasLojas) !== antes
  }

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

  const registrarTempo = (id: string, segundos: number, quando: Date): Resultado => {
    const registrado = biblioteca.registrarTempo(id, segundos, quando)
    if (registrado.ok) progresso.registrar(id, quando)
    return registrado
  }

  /** Quem abre o jogo é a loja, e a sessão começa quando ele aparece entre os programas abertos. */
  const abrirEpic = async ({ id, endereco }: JogoEpic): Promise<Resultado> => {
    if (sessoes.rodando(id)) return { ok: false, erro: 'Esse jogo já está aberto.' }
    try {
      await shell.openExternal(endereco)
    } catch (erro) {
      console.error('Não foi possível chamar a Epic:', erro)
      return { ok: false, erro: 'Não foi possível abrir a Epic Games.' }
    }
    return eAvisar(registrarTempo(id, 0, new Date()))
  }
  const abrirBattleNet = async ({ id, programa, argumentos, prefixo }: JogoBattleNet): Promise<Resultado> => {
    if (sessoes.rodando(id)) return { ok: false, erro: 'Esse jogo já está aberto.' }
    // Abrir com um Wine diferente do que a pessoa usa poderia estragar a instalação dela.
    if (prefixo) return { ok: false, erro: 'No Linux, abra este jogo pelo Battle.net. O Kymera percebe e conta as horas.' }
    const falhou = await new Promise<Error | null>((responder) => {
      if (!programa) return responder(new Error('Programa ausente'))
      iniciarProcesso({ programa, argumentos, pasta: dirname(programa), literal: true }).once('error', responder).once('spawn', () => responder(null))
    })
    if (falhou) {
      console.error('Não foi possível chamar o Battle.net:', falhou)
      return { ok: false, erro: 'Não foi possível abrir o Battle.net.' }
    }
    return eAvisar(registrarTempo(id, 0, new Date()))
  }

  // No Wayland, só o XWayland deixa uma janela ficar por cima das outras.
  const wayland = process.platform === 'linux' && Boolean(process.env.WAYLAND_DISPLAY)
  const mangohud = process.platform === 'linux' ? new MangoHud(join(app.getPath('userData'), 'fps')) : null
  const prepararMangohud = () => {
    mangohud?.preparar(true)
    return mangohud?.configuracao ?? null
  }
  const medidor = new Medidor(
    (desempenho) => overlay.medir(desempenho),
    async () => (await mangohud?.ler()) ?? null
  )
  const overlay: Overlay = new Overlay({
    arquivo: join(app.getPath('userData'), 'overlay.json'),
    wayland,
    indisponivel: wayland && !process.env.DISPLAY,
    criarJanelas: (avisos, aoCair) => (wayland ? new JanelasDeFora(avisos, responderCapa, aoCair) : new Janelas(avisos)),
    medidor,
    verFps: () =>
      mangohud && {
        instalado: procurarFerramentas(limparAmbiente(process.env), []).mangohud,
        opcoesDaSteam: mangohud.opcoesDaSteam,
        sistema: descobrirSistema()
      },
    aoMudar: (estado) => enviar(CANAIS.overlayMudou, estado),
    aoGuardar: ({ ligado, geral, jogos }) => mangohud?.preparar(ligado && [geral, ...Object.values(jogos)].some((a) => a.fps)),
    aoMudarVez: (vez) => {
      void mangohud?.limpar()
      // Atrás do jogo, a interface ficaria lenta para contar quem está falando.
      janelaPrincipal()?.webContents.setBackgroundThrottling(!vez.ativo)
      enviar(CANAIS.overlayVez, vez)
    },
    aoPedir: (pedido) => enviar(CANAIS.overlayPediu, pedido),
    aoSinalizar: (janela, sinal) => enviar(CANAIS.overlaySinalizou, { janela, sinal }),
    mostrarKymera
  })
  atender(CANAIS.overlay, (_, pedida: unknown, ...dados: unknown[]) => {
    const acao = ACOES_DO_OVERLAY.find((a) => a === pedida)
    if (!acao) throw new Error('Ação desconhecida.')
    return (overlay[acao] as (...dados: unknown[]) => unknown).apply(overlay, dados)
  })

  const avisar = () => {
    const jogos = listar()
    enviar(CANAIS.jogosMudaram, jogos)
    overlay.jogoMudou(jogos.find((j) => j.rodando)?.id ?? null)
    partidas.jogosMudaram()
  }
  const sessoes = new Sessoes({
    registrar: registrarTempo,
    aoMudar: () => {
      avisar()
      amigos.algoMudou()
      void lerSaves()
    },
    aoTerminar: (id, desde) => {
      // Se ele acabou de aprender onde o save fica, as conquistas já saem dessa pasta.
      void saves.jogoFechou(id, desde).then(lerSaves)
      void lerSaves().then(() => progresso.sincronizar())
    }
  })
  if (biblioteca.lojas.ativa) void atualizarLojas().then((mudou) => mudou && avisar())

  const eAvisar = (resultado: Resultado): Resultado => {
    if (resultado.ok) {
      progresso.conferir()
      avisar()
    }
    return resultado
  }

  atender(CANAIS.listarJogos, listar)

  const escolher = async (
    title: string,
    propriedade: 'openFile' | 'openDirectory' = 'openFile',
    filters: FileFilter[] = []
  ): Promise<string | null> => {
    const janela = janelaPrincipal()
    if (!janela) return null
    const { filePaths } = await dialog.showOpenDialog(janela, { title, properties: [propriedade], filters })
    return filePaths[0] ?? null
  }
  const escolherArquivo = async (title: string, filters?: FileFilter[]): Promise<string | null> => {
    const caminho = await escolher(title, 'openFile', filters)
    if (caminho) escolhidos.add(caminho)
    return caminho
  }
  const comNome = (caminho: string | null, nomear: (caminho: string) => string): ExecutavelEscolhido | null =>
    caminho ? { caminho, nomeSugerido: nomear(caminho) } : null

  atender(CANAIS.escolherExecutavel, async () =>
    comNome(await escolherArquivo(t('Escolher o arquivo do jogo'), filtros()), (c) => sugerirNome(c, process.platform))
  )
  atender(CANAIS.escolherPastaDoJogo, async (): Promise<PastaDeJogo | null> => {
    const pasta = await escolher(t('Escolher a pasta do jogo'), 'openDirectory')
    if (!pasta) return null
    const achado = await procurarProgramas(pasta, process.platform)
    for (const { caminho } of achado.achados) escolhidos.add(caminho)
    return achado
  })
  atender(CANAIS.escolherRom, async () =>
    comNome(await escolherArquivo(t('Escolher o arquivo do jogo')), (c) => parse(c).name.replace(/_+/g, ' ').trim())
  )
  const lembrarEmulador = (caminho: string): EmuladorNaTela => {
    escolhidos.add(caminho)
    return descreverEmulador(caminho, process.platform)
  }
  atender(CANAIS.verEmuladores, (): EmuladorNaTela[] => {
    const usados = biblioteca.listar().flatMap(({ emulador }) => (emulador && existsSync(emulador) ? [emulador] : []))
    const instalados = process.platform === 'linux' ? procurarEmuladores(limparAmbiente(process.env)) : []
    return [...new Set([...usados.reverse(), ...instalados.map((e) => e.caminho)])].map(lembrarEmulador)
  })
  atender(CANAIS.escolherEmulador, async (): Promise<EmuladorNaTela | null> => {
    const caminho = await escolherArquivo(t('Escolher o programa'), filtros())
    return caminho ? lembrarEmulador(caminho) : null
  })
  atender(CANAIS.escolherNucleo, () =>
    escolherArquivo(t('Escolher o núcleo do RetroArch'), [{ name: t('Núcleos'), extensions: ['so', 'dll'] }])
  )

  /** Tudo o que será executado precisa ter passado por uma janela do sistema ou pela busca do Kymera. */
  const lerComoAbrir = (pedido: unknown): ComoAbrir | undefined | null => {
    if (pedido === undefined) return undefined
    const { tipo, emulador, nucleo } = Object(pedido) as Record<string, unknown>
    if (tipo !== 'emulador' || typeof emulador !== 'string' || !escolhidos.has(emulador)) return null
    if (!descreverEmulador(emulador, process.platform).pedeNucleo) return { tipo, emulador }
    return typeof nucleo === 'string' && escolhidos.has(nucleo) ? { tipo, emulador, nucleo } : null
  }
  atender(CANAIS.adicionarJogo, (_, nome: unknown, executavel: unknown, pedido: unknown): Resultado => {
    if (typeof nome !== 'string' || typeof executavel !== 'string' || !escolhidos.has(executavel)) {
      return { ok: false, erro: 'Escolha o arquivo do jogo.' }
    }
    const como = lerComoAbrir(pedido)
    if (como === null) return { ok: false, erro: 'Escolha o programa que abre esse jogo.' }
    const adicionado = eAvisar(biblioteca.adicionar(nome, executavel, como))
    if (adicionado.ok && como?.tipo !== 'emulador') permitirExecutar(executavel)
    return adicionado
  })

  atender(CANAIS.renomearJogo, (_, id: unknown, nome: unknown) =>
    eAvisar(biblioteca.renomear(String(id), String(nome)))
  )

  atender(CANAIS.removerJogo, (_, id: unknown): Resultado => {
    const steam = buscarSteam(String(id))
    if (steam) return eAvisar(biblioteca.ocultarSteam(steam.appId))
    if (sessoes.rodando(String(id))) return { ok: false, erro: 'Feche o jogo antes de remover.' }
    if (jogosDasLojas.some((j) => j.id === id)) return eAvisar(biblioteca.ocultarDaLoja(String(id)))
    return eAvisar(biblioteca.remover(String(id)))
  })

  atender(CANAIS.favoritarJogo, (_, id: unknown, favorito: unknown): Resultado => {
    if (!listar().some((j) => j.id === id)) {
      return { ok: false, erro: 'Esse jogo não está mais na biblioteca.' }
    }
    return eAvisar(biblioteca.favoritar(String(id), favorito === true))
  })

  /** O arquivo do jogo pode só abrir outro programa. A pasta de um emulador vale para todos os jogos dele. */
  const continuarNoWindows = ({ tipo, executavel }: Jogo, desde: number) =>
    tipo === 'emulador' || process.platform !== 'win32' ? undefined : () => continuaNaPasta(dirname(executavel), desde)

  atender(CANAIS.abrirJogo, (_, pedido: unknown): Resultado | Promise<Resultado> => {
    const id = String(pedido)
    const steam = buscarSteam(id)
    if (steam) return abrirSteam(steam)
    const daLoja = jogosDasLojas.find((j) => j.id === id)
    if (daLoja?.origem === 'epic') return abrirEpic(daLoja)
    if (daLoja?.origem === 'battlenet') return abrirBattleNet(daLoja)
    if (daLoja) {
      const desde = Date.now()
      const continuar =
        daLoja.pasta && process.platform === 'win32' ? () => continuaNaPasta(daLoja.pasta!, desde) : undefined
      return sessoes.abrir(id, () => iniciarProcesso(daLoja.comando), continuar)
    }
    const jogo = biblioteca.buscar(id)
    if (!jogo) return { ok: false, erro: 'Esse jogo não está mais na biblioteca.' }
    const desde = Date.now()
    return sessoes.abrir(
      id,
      () => abrirJogoAdicionado(jogo, overlay.contaFps(id) ? prepararMangohud() : null),
      continuarNoWindows(jogo, desde)
    )
  })

  atender(CANAIS.importarJogos, async (): Promise<Resultado> => {
    await atualizarLojas()
    if (jogosDasLojas.length > 0) {
      const ativadas = eAvisar(biblioteca.ativarLojas())
      if (!ativadas.ok) return ativadas
    }
    const encontrada = atualizarSteam()
    const atualizada = await conta.atualizar()
    void atualizarConquistas()
    if (!atualizada.ok) return atualizada
    if (instalados.length > 0 || conta.jogos.length > 0) return eAvisar(biblioteca.ativarSteam())
    if (jogosDasLojas.length > 0) return { ok: true }
    if (process.platform === 'win32') {
      return { ok: false, erro: 'Nenhum jogo da Steam, da Epic, da GOG ou do Battle.net foi encontrado.' }
    }
    return {
      ok: false,
      erro: encontrada
        ? 'A Steam não tem jogos instalados neste computador.'
        : 'A Steam não foi encontrada neste computador.'
    }
  })

  // Quem volta para o Kymera pode ter instalado, removido ou jogado algo nas lojas.
  app.on('browser-window-focus', (_, focada) => {
    if (focada !== janelaPrincipal()) return
    // O Kymera pode ter aberto sem internet.
    void conta.buscarProvedores()
    amigos.voltou()
    void saves.atualizarSeVelha()
    void retro.atualizarSeVelho()
    if (biblioteca.lojas.ativa) void atualizarLojas().then((mudou) => mudou && avisar())
    if (!biblioteca.steam.ativa) return
    const antes = JSON.stringify(instalados)
    atualizarSteam()
    if (JSON.stringify(instalados) !== antes) avisar()
  })

  /** Ícones do último jogo aberto no perfil. A interface só conhece a posição de cada um. */
  let icones: { appId: string; enderecos: (string | null)[] } = { appId: '', enderecos: [] }
  atender(CANAIS.verConquistas, async (_, id: unknown): Promise<ResultadoConquistas> => {
    if (jogosContados().some((j) => j.id === id)) return { ok: true, conquistas: progresso.conquistas(String(id)) }
    const deEmulador = biblioteca.buscar(String(id))
    if (deEmulador?.tipo === 'emulador') return retro.verPeloNome(deEmulador.nome)
    const jogo = buscarSteam(String(id))
    if (!jogo) return { ok: false, erro: 'Esse jogo não está mais na biblioteca.' }
    const [resultado, raridades] = await Promise.all([
      conta.listarConquistas(jogo.appId),
      lojaSteam.raridades(jogo.appId).catch(() => null)
    ])
    if (!resultado.ok) return resultado
    icones = { appId: jogo.appId, enderecos: resultado.conquistas.map((c) => c.icone) }
    return {
      ok: true,
      conquistas: resultado.conquistas.map((c, i) => ({
        ...c,
        raridade: c.nome !== null ? (raridades?.get(c.nome) ?? null) : null,
        icone: c.icone?.startsWith('https://') ? `${PROTOCOLO_CAPA}://conquista/${jogo.appId}/${i}` : null
      }))
    }
  })

  atender(CANAIS.pagina, (_, pedida: unknown, ...dados: unknown[]) => {
    const acao = ACOES_DA_PAGINA.find((a) => a === pedida)
    if (!acao) throw new Error('Ação desconhecida.')
    // Sem conta, nada é buscado na internet.
    if (!conta.conectada) return { ok: false, erro: 'Entre na sua conta para ver a página do jogo.' }
    return (pagina[acao] as (...dados: unknown[]) => unknown).apply(pagina, dados)
  })
  atender(CANAIS.mods, (_, pedida: unknown, ...dados: unknown[]) => {
    const acao = ACOES_DOS_MODS.find((a) => a === pedida)
    if (!acao) throw new Error('Ação desconhecida.')
    return (mods[acao] as (...dados: unknown[]) => unknown).apply(mods, dados)
  })

  /** Lê a conta salva. Enquanto isso, não dá para saber se é preciso entrar. */
  const carregada = conta.carregar()
  atender(CANAIS.verConta, async (): Promise<ContaNaTela> => {
    await carregada
    void conta.buscarProvedores()
    return conta.naTela()
  })
  /** Faz algo que pode trocar a conta da Steam e deixa a biblioteca de acordo com ela. */
  const mudarConta = async <R extends ResultadoLogin>(mudar: () => Promise<R>): Promise<R | Resultado> => {
    const { sessao, steamId } = conta
    const resultado = await mudar()
    if (conta.sessao === sessao && conta.steamId === steamId) return resultado
    // A busca em andamento era da sessão anterior.
    pararBusca()
    if (conta.steamId === steamId) {
      void atualizarConquistas()
      return resultado
    }
    // A coleção é da conta anterior.
    colecao.apagar()
    atualizarSteam()
    avisar()
    if (!conta.steamId) return resultado
    void atualizarConquistas()
    if (biblioteca.steam.ativa) return resultado
    const ativada = eAvisar(biblioteca.ativarSteam())
    return resultado.ok ? ativada : resultado
  }
  atender(CANAIS.entrar, async (_, pedido: unknown): Promise<ResultadoLogin> => {
    const provedor = PROVEDORES.find((p) => p === pedido)
    if (!provedor || provedor === 'email') return { ok: false, erro: 'Opção inválida.' }
    return mudarConta(() => conta.entrar(provedor))
  })
  atender(CANAIS.pedirCodigoEmail, (_, email: unknown, humano: unknown) =>
    conta.pedirCodigoEmail(String(email), typeof humano === 'string' ? humano : null)
  )
  atender(CANAIS.entrarComEmail, (_, numero: unknown) =>
    mudarConta(() => conta.entrarComEmail(String(numero)))
  )
  atender(CANAIS.juntarContas, () => mudarConta(() => conta.juntar()))
  atender(CANAIS.desligarLogin, (_, pedido: unknown) => {
    const provedor: Provedor | undefined = PROVEDORES.find((p) => p === pedido)
    if (!provedor) return { ok: false, erro: 'Opção inválida.' }
    return mudarConta(() => conta.desligarLogin(provedor))
  })
  atender(CANAIS.escolherNome, (_, nome: unknown) => conta.escolherNome(String(nome)))
  atender(CANAIS.editarPerfil, (_, mudancas: unknown) => conta.editarPerfil(Object(mudancas)))
  atender(CANAIS.cancelarEntrada, () => conta.cancelar())
  limparSessao = () => {
    aviso?.close()
    fecharAvisosDeAmizade()
    fecharAvisosDePartida()
    fecharAvisosDeConquista()
    overlay.esquecerAvisos()
    pararBusca()
    colecao.apagar()
    void voz.despedir()
  }
  const sair = () => {
    limparSessao?.()
    conta.sair()
  }
  atender(CANAIS.sair, () => {
    // O pedido já leva a sessão, então a saída não precisa esperar.
    void amigos.despedir()
    void voz.despedir()
    sair()
  })

  atender(CANAIS.verAmigos, (): AmigosNaTela => amigos.naTela())
  atender(CANAIS.adicionarAmigo, (_, codigo: unknown) => amigos.adicionar(String(codigo)))
  atender(CANAIS.aceitarAmigo, (_, id: unknown) => amigos.aceitar(String(id)))
  atender(CANAIS.desfazerAmigo, (_, id: unknown) => amigos.desfazer(String(id)))
  atender(CANAIS.copiarCodigo, () => clipboard.writeText(amigos.naTela().codigo))
  atender(CANAIS.trocarCodigo, () => amigos.trocarCodigo())
  atender(CANAIS.mudarModo, (_, modo: unknown) => amigos.mudarModo(modo))
  atender(CANAIS.mostrarMusica, (_, mostrar: unknown) => amigos.mostrarMusica(mostrar === true))
  atender(CANAIS.ouvirMusica, async (_, musica: Musica): Promise<Resultado> => {
    try {
      await shell.openExternal(enderecoDaMusica(musica))
      return { ok: true }
    } catch (erro) {
      console.error('Não foi possível abrir o Spotify:', erro)
      return { ok: false, erro: 'Não foi possível abrir o Spotify.' }
    }
  })
  atender(CANAIS.verConversas, () => conversas.naTela())
  atender(CANAIS.lerConversa, (_, amigo: unknown, antes: unknown) =>
    conversas.ler(String(amigo), Number(antes) || undefined)
  )
  atender(CANAIS.enviarMensagem, (_, amigo: unknown, mensagem: MensagemNova, chave: unknown) =>
    conversas.enviar(String(amigo), mensagem, String(chave))
  )
  atender(CANAIS.marcarLida, (_, amigo: unknown, ate: unknown) => conversas.marcarLida(String(amigo), Number(ate)))
  atender(CANAIS.apagarMensagem, (_, id: unknown) => conversas.apagar(Number(id)))
  atender(CANAIS.reagirNaConversa, (_, id: unknown, emoji: unknown, por: unknown) =>
    conversas.reagir(Number(id), String(emoji), por === true)
  )
  atender(CANAIS.anexos, (_, pedida: unknown, ...dados: unknown[]) => {
    const acao = ACOES_DOS_ANEXOS.find((a) => a === pedida)
    if (!acao) throw new Error('Ação desconhecida.')
    return (anexos[acao] as (...dados: unknown[]) => unknown).apply(anexos, dados)
  })
  atender(CANAIS.servidores, (_, pedida: unknown, ...dados: unknown[]) => {
    const acao = ACOES_DOS_SERVIDORES.find((a) => a === pedida)
    if (!acao) throw new Error('Ação desconhecida.')
    return (servidores[acao] as (...dados: unknown[]) => unknown).apply(servidores, dados)
  })
  atender(CANAIS.administracao, (_, pedida: unknown, ...dados: unknown[]) => {
    const acao = ACOES_DA_ADMINISTRACAO.find((a) => a === pedida)
    if (!acao) throw new Error('Ação desconhecida.')
    return (administracao[acao] as (...dados: unknown[]) => unknown).apply(administracao, dados)
  })
  atender(CANAIS.protecao, (_, pedida: unknown, ...dados: unknown[]) => {
    const acao = ACOES_DA_PROTECAO.find((a) => a === pedida)
    if (!acao) throw new Error('Ação desconhecida.')
    return (protecao[acao] as (...dados: unknown[]) => unknown).apply(protecao, dados)
  })
  atender(CANAIS.perfis, (_, pedida: unknown, ...dados: unknown[]) => {
    const acao = ACOES_DOS_PERFIS.find((a) => a === pedida)
    if (!acao) throw new Error('Ação desconhecida.')
    return (perfis[acao] as (...dados: unknown[]) => unknown).apply(perfis, dados)
  })
  atender(CANAIS.partidas, (_, pedida: unknown, ...dados: unknown[]) => {
    const acao = ACOES_DAS_PARTIDAS.find((a) => a === pedida)
    if (!acao) throw new Error('Ação desconhecida.')
    return (partidas[acao] as (...dados: unknown[]) => unknown).apply(partidas, dados)
  })
  atender(CANAIS.pegarPartida, () => {
    const codigo = partidaAberta
    partidaAberta = null
    return codigo
  })
  atender(CANAIS.voz, (_, pedida: unknown, ...dados: unknown[]) => {
    const acao = ACOES_DA_VOZ.find((a) => a === pedida)
    if (!acao) throw new Error('Ação desconhecida.')
    return (voz[acao] as (...dados: unknown[]) => unknown).apply(voz, dados)
  })
  atender(CANAIS.retro, (_, pedida: unknown, ...dados: unknown[]) => {
    const acao = ACOES_DO_RETRO.find((a) => a === pedida)
    if (!acao) throw new Error('Ação desconhecida.')
    return (retro[acao] as (...dados: unknown[]) => unknown).apply(retro, dados)
  })
  atender(CANAIS.saves, (_, pedida: unknown, ...dados: unknown[]) => {
    const acao = ACOES_DOS_SAVES.find((a) => a === pedida)
    if (!acao) throw new Error('Ação desconhecida.')
    return (saves[acao] as (...dados: unknown[]) => unknown).apply(saves, dados)
  })
  atender(CANAIS.copiarTexto, (_, texto: unknown) => clipboard.writeText(String(texto)))
  atender(CANAIS.apagarDadosDeAmigos, async (): Promise<Resultado> => {
    const apagado = await amigos.apagar()
    if (apagado.ok) {
      await saves.desligar()
      await retro.esquecer()
      sair()
    }
    return apagado
  })

  atender(CANAIS.verColecao, verColecao)
  atender(CANAIS.verCarregamento, () => carregamento)
  void carregada.then(abrirRetro)
  void carregada
    .then(() => conta.atualizar())
    .then(atualizarConquistas)

  /** Capa ou arte na loja da Steam. */
  const buscarNaLoja = async (appId: string, arte: boolean): Promise<Response | null> => {
    const naLoja = await lojaSteam.item(appId).catch(() => null)
    const arquivo = arte ? 'library_hero.jpg' : 'library_600x900.jpg'
    // O endereço fixo serve aos jogos que saíram da loja. Nos mais novos, ele falta ou está vencido.
    const endereco = (arte ? naLoja?.arte : naLoja?.capa) ?? `${IMAGENS_STEAM}/${appId}/${arquivo}`
    return net.fetch(endereco).catch(() => null)
  }

  const buscarIcone = async (appId: string, icone: string | null | undefined): Promise<Response | null> => {
    if (!icone?.startsWith('https://')) return null
    const atual = await net.fetch(enderecoDoIcone(appId, icone)).catch(() => null)
    return atual?.ok ? atual : net.fetch(icone).catch(() => null)
  }

  const responderCapa = async (endereco: string, trecho: string | null = null): Promise<Response> => {
    const { hostname, pathname } = new URL(endereco)
    const ausente = new Response(null, { status: 404 })
    if (hostname === 'conta') {
      return conta.avatar?.startsWith('https://') ? net.fetch(conta.avatar).catch(() => ausente) : ausente
    }
    if (hostname === 'amigo') {
      const foto = amigos.avatar(pathname.split('/')[1] ?? '')
      return foto?.startsWith('https://') ? net.fetch(foto).catch(() => ausente) : ausente
    }
    if (hostname === 'membro') {
      const foto = fotos.get(pathname.split('/')[1] ?? '')
      return foto?.startsWith('https://') ? net.fetch(foto).catch(() => ausente) : ausente
    }
    if (hostname === 'loja' && conta.conectada) {
      let endereco: string
      try {
        endereco = decodeURIComponent(pathname.slice(1))
      } catch {
        return ausente
      }
      return IMAGENS_DA_LOJA.test(endereco) ? net.fetch(endereco).catch(() => ausente) : ausente
    }
    if (hostname === 'video' && conta.conectada) {
      // O vídeo é pedido em pedaços, para dar para pular partes.
      const headers = trecho ? { range: trecho } : undefined
      return net.fetch(VIDEOS_STEAM + pathname.slice(1), { headers }).catch(() => ausente)
    }
    if (hostname === 'jogo-de-amigo') {
      const appId = pathname.slice(1)
      return ((amigos.algumJoga(appId) || servidores.algumJoga(appId)) && (await buscarNaLoja(appId, false))) || ausente
    }
    if (hostname === 'capa-de-partida' || hostname === 'arte-de-partida') {
      const appId = pathname.slice(1)
      return (jogosDePartidas.has(appId) && (await buscarNaLoja(appId, hostname === 'arte-de-partida'))) || ausente
    }
    if (hostname === 'retro') {
      const imagem = retro.ligada ? enderecoDaImagem(pathname) : null
      return imagem ? net.fetch(imagem).catch(() => ausente) : ausente
    }
    if (hostname === 'icone-de-amigo' && conta.conectada) {
      const icone = enderecoDoIconeDoPerfil(pathname.slice(1))
      return icone ? net.fetch(icone).catch(() => ausente) : ausente
    }
    if (hostname === 'conquista') {
      const [appId = '', posicao] = pathname.slice(1).split('/')
      const icone = appId === icones.appId ? icones.enderecos[Number(posicao)] : null
      return (await buscarIcone(appId, icone)) ?? ausente
    }
    if (hostname === 'feita') {
      const [appId = '', arquivo = ''] = pathname.slice(1).split('/')
      const icone = colecao.doJogo(appId).find((c) => c.icone?.endsWith(`/${arquivo}`))?.icone
      return (await buscarIcone(appId, icone)) ?? ausente
    }
    const jogo = jogosSteam().find((j) => j.appId === pathname.slice(1))
    const arte = hostname === 'arte'
    const local = arte ? jogo?.arte : jogo?.capa
    if (local) return net.fetch(pathToFileURL(local).href).catch(() => ausente)
    if (!jogo || !conta.conectada) return ausente
    return (await buscarNaLoja(jogo.appId, arte)) ?? ausente
  }
  protocol.handle(PROTOCOLO_CAPA, (pedido) => responderCapa(pedido.url, pedido.headers.get('range')))

  setInterval(() => {
    sessoes.contarTodas()
    void lerSaves()
  }, INTERVALO_CONTAGEM_MS)
  app.on('before-quit', () => sessoes.contarTodas())

  /** Jogo adicionado à mão que está sendo contado porque a Steam o abriu. */
  let contadoPelaSteam: string | null = null
  const contarPelaSteam = (appId: string) => {
    const jogo = catalogo.aMaoPelaSteam(appId, instaladosAqui())
    if (!jogo || sessoes.rodando(jogo.id)) return
    contadoPelaSteam = jogo.id
    sessoes.comecar(jogo.id)
  }
  const verSteam = async () => {
    // Um jogo adicionado à mão também pode ser aberto pela Steam, e o save dele precisa ser guardado.
    const olhar = (!SERVIDOR || conta.conectada) && (biblioteca.steam.ativa || biblioteca.listar().some((j) => j.tipo !== 'emulador'))
    const appId = olhar ? await lerJogoAbertoNaSteam() : null
    if (appId === abertoNaSteam) return
    if (contadoPelaSteam && sessoes.rodando(contadoPelaSteam)) {
      // Ao terminar, a sessão também guarda o save.
      sessoes.terminar(contadoPelaSteam)
    } else if (abertoNaSteam) void saves.jogoFechou(PREFIXO_STEAM + abertoNaSteam)
    contadoPelaSteam = null
    abertoNaSteam = appId
    if (appId) contarPelaSteam(appId)
    void lerSaves()
    avisar()
    amigos.algoMudou()
  }
  /** Hora em que cada jogo aberto por fora apareceu. */
  const vistos = new Map<string, number>()
  const adicionados = () =>
    SERVIDOR && !conta.conectada ? [] : biblioteca.listar().filter((j) => j.tipo !== 'emulador')
  const dasLojas = () => (SERVIDOR && !conta.conectada ? [] : jogosDasLojas.filter((j) => lojaNaBiblioteca(j.id)))
  const porFora = new PorFora({
    jogos: adicionados,
    dasLojas,
    rodando: (id) => sessoes.rodando(id),
    comecar: (id) => {
      vistos.set(id, Date.now())
      sessoes.comecar(id)
    },
    terminar: (id) => {
      const jogo = biblioteca.buscar(id)
      const desde = vistos.get(id) ?? Date.now()
      const pasta = jogosDasLojas.find((j) => j.id === id)?.pasta
      sessoes.fechou(id, jogo ? continuarNoWindows(jogo, desde) : pasta ? () => continuaNaPasta(pasta, desde) : undefined)
    }
  })
  acompanharAbertos(
    (abertos) => void porFora.receber(abertos),
    () => adicionados().length > 0 || dasLojas().length > 0
  )
  void verSteam()
  setInterval(() => void verSteam(), INTERVALO_STEAM_MS)
  // Sem o RetroAchievements ligado, os programas abertos não são olhados.
  setInterval(() => {
    if (retro.ligada) void lerEmuladorAberto().then((emulador) => retro.mudarEmulador(emulador))
  }, INTERVALO_EMULADOR_MS)

  return {
    algumAberto: () => sessoes.algumaAberta,
    abrirPartida,
    overlay,
    idiomaMudou: () => {
      void voz.despedir()
      overlay.abrirDeNovo()
      lojaSteam.esquecer()
      // Os nomes das conquistas também vêm da Steam no idioma da pessoa.
      pararBusca()
      colecao.apagar()
      void atualizarConquistas()
    },
    despedir: () =>
      Promise.race([
        Promise.all([amigos.despedir(), voz.despedir()]).then(() => {}),
        new Promise<void>((pronto) => setTimeout(pronto, ESPERA_AO_FECHAR_MS))
      ])
  }
}
