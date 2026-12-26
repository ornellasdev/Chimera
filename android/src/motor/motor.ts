import {
  PROVEDORES,
  type AmigosNaTela,
  type AnexosNaTela,
  type AssinaturaNaTela,
  type Verificacao,
  type AvisoDaVoz,
  type Carregamento,
  type EstadoDaVoz,
  type AtualizacaoNaTela,
  type ApiKymera,
  type LoginNaTela,
  type PartidaNaTela,
  type MudancasDoPerfil,
  type PessoaNaTela,
  type Provedor,
  type ResultadoLogin,
  type ConquistaFeita,
  type ConversaNaTela,
  type ConquistaNaTela,
  type Conquistas,
  type ContaNaTela,
  type JogoNaTela,
  type MensagemNova,
  type NovidadesNaTela,
  type Resultado,
  type RetroNaTela,
  type SavesNaTela,
  type ServidorNaTela,
  type ResultadoConquistas,
  type VersaoAnterior
} from '@app/compartilhado/api'
import { emParalelo, emPartes } from '@app/compartilhado/paralelo'
import { conquistasNaTela, contagem, feitasNaTela } from '@app/compartilhado/progresso'
import { Administracao } from '@app/main/administracao'
import { enderecoDoIconeDoPerfil, PerfisDosAmigos } from '@app/main/perfis'
import { Protecao } from '@app/main/protecao'
import { Anexos } from '@app/main/anexos'
import { Atualizacao, type Motor as MotorDeAtualizacao } from '@app/main/atualizacao'
import type { Resposta } from '@app/main/conta'
import { Conversas } from '@app/main/conversas'
import { PedidosNovos } from '@app/main/pedidos-novos'
import { enderecoDoIcone, LojaSteam } from '@app/main/loja-steam'
import { Partidas } from '@app/main/partidas'
import { Pagina } from '@app/main/pagina'
import { Retro, type DadosDoRetro } from '@app/main/retro'
import { Servidores } from '@app/main/servidores'
import { Voz } from '@app/main/voz'
import { enderecoDaMusica, type Musica } from '@app/compartilhado/musica'
import type { Celular, JogoAbertoNoCelular, JogoDaPlayStore, MusicaNoCelular } from './celular'
import type { Guarda } from './guarda'
import { Saves, type ApiDosSavesNoCelular } from './saves'
import { idioma, localidade, t, type Idioma } from '@app/compartilhado/idioma'

const PREFIXO_STEAM = 'steam:'
/** Serve aos jogos que saíram da loja, que não respondem mais com o endereço das imagens. */
const IMAGENS_STEAM = 'https://cdn.cloudflare.steamstatic.com/steam/apps'
const capaNaSteam = (appId: string) => `${IMAGENS_STEAM}/${appId}/library_600x900.jpg`
const RETORNO = 'br.com.ornsoft.kymera:'
const MINUTO_MS = 60_000
/** O servidor também guarda as respostas da Steam por este tempo. */
const VALIDADE_MS = 5 * MINUTO_MS
const ESPERA_DOS_JOGOS_MS = MINUTO_MS
const INTERVALO_DOS_AMIGOS_MS = MINUTO_MS
const VALIDADE_LOGIN_MS = 15 * MINUTO_MS
const VALIDADE_CAPAS_MS = 7 * 24 * 60 * MINUTO_MS
/** O máximo que o servidor aceita por pedido de conquistas. */
const JOGOS_POR_PEDIDO = 20
const PEDIDOS_JUNTOS = 3
const JOGOS_JUNTOS = 6
const JOGOS_POR_AVISO = 10
/** O mesmo número que a loja da Steam responde de uma vez. */
const CAPAS_POR_VEZ = 50
/** Com tantas falhas seguidas, o servidor está fora do ar e a busca fica para depois. */
const FALHAS_SEGUIDAS = 3

/** O que o celular faz do que o aplicativo de computador faz. */
export type ApiDoCelular = Pick<
  ApiKymera,
  | 'listarJogos'
  | 'aoMudarJogos'
  | 'favoritarJogo'
  | 'abrirJogo'
  | 'verConquistas'
  | 'verColecao'
  | 'aoMudarColecao'
  | 'verCarregamento'
  | 'aoMudarCarregamento'
  | 'verConta'
  | 'aoMudarConta'
  | 'entrar'
  | 'pedirCodigoEmail'
  | 'entrarComEmail'
  | 'escolherNome'
  | 'editarPerfil'
  | 'juntarContas'
  | 'desligarLogin'
  | 'cancelarEntrada'
  | 'apagarDadosDeAmigos'
  | 'verAmigos'
  | 'aoMudarAmigos'
  | 'aoReceberPedido'
  | 'adicionarAmigo'
  | 'aceitarAmigo'
  | 'desfazerAmigo'
  | 'copiarCodigo'
  | 'trocarCodigo'
  | 'verConversas'
  | 'aoMudarConversas'
  | 'lerConversa'
  | 'enviarMensagem'
  | 'anexos'
  | 'aoMudarAnexos'
  | 'marcarLida'
  | 'apagarMensagem'
  | 'reagirNaConversa'
  | 'servidores'
  | 'administracao'
  | 'protecao'
  | 'perfis'
  | 'partidas'
  | 'aoMudarPartidas'
  | 'aoMudarPartida'
  | 'pegarPartida'
  | 'aoReceberPartida'
  | 'pagina'
  | 'retro'
  | 'aoMudarRetro'
  | 'aoMudarServidores'
  | 'pegarConvite'
  | 'aoReceberConvite'
  | 'aoMudarSaves'
  | 'aoMudarCanal'
  | 'voz'
  | 'aoMudarVoz'
  | 'aoAvisarVoz'
  | 'copiarTexto'
  | 'sair'
  | 'verAtualizacao'
  | 'procurarAtualizacao'
  | 'baixarAtualizacao'
  | 'instalarAtualizacao'
  | 'aoMudarAtualizacao'
  | 'verNovidades'
  | 'novidadesVistas'
  | 'mudarIdioma'
> & { saves: ApiDosSavesNoCelular }

interface JogoDaConta {
  appId: string
  nome: string
  minutosJogados: number
  ultimaVez: string | null
}

/** Login que espera a volta do navegador. */
interface Login {
  verificador: string
  quando: number
  /** Quando o pedido não é um login: a permissão para ver os saves. */
  para?: 'drive'
}

/** Prova de um login feito agora. */
interface Comprovante {
  codigo: string
  verificador: string
}

const chaveDosFavoritos = (conta: string | undefined) => (conta ? `favoritos-${conta}` : 'favoritos')

interface DadosDaConta {
  perfil: {
    /** Falta nas contas salvas até a versão 0.16.0. */
    id?: string
    /** `null` para quem não ligou a Steam. */
    steamId: string | null
    nome: string
    avatar: string | null
    logins?: LoginNaTela[]
    semNome?: boolean
    /** Faltam nas contas salvas até a versão 0.20.0. */
    fotoEscolhida?: boolean
    descricao?: string
    fundo?: string | null
    /** Faltam nas contas salvas até a versão 0.23.0. */
    administra?: boolean
    assinatura?: AssinaturaNaTela | null
    /** Falta nas contas salvas até a versão 0.31.0. */
    verificacao?: Verificacao | null
  }
  /** `null` quando os detalhes de jogos da conta são privados na Steam. */
  jogos: JogoDaConta[] | null
  /** Por jogo, com o tempo de jogo da consulta. O total é zero nos que não têm conquistas. */
  conquistas: Record<string, Conquistas & { minutosJogados: number }>
}

interface ListaDeAmigos {
  codigo: string
  amigos: (PessoaNaTela & {
    /** Falta nos servidores mais antigos. */
    descricao?: string
    estado: 'online' | 'ausente' | 'offline'
    jogo: { nome: string; appId: string | null; noCelular?: boolean } | null
    musica?: Musica | null
  })[]
  recebidos: PessoaNaTela[]
  enviados: PessoaNaTela[]
}

/** Por jogo, com quantas conquistas havia na consulta. Se o número mudar, há novas. */
type Colecao = Record<string, { feitas: number; lista: Omit<ConquistaFeita, 'jogo'>[] }>

type Imagens = Record<string, { capa: string; arte: string; quando: number }>

interface Opcoes {
  /** Endereço do servidor do Kymera, sem barra no fim. */
  servidor: string
  guarda: Guarda
  celular: Celular
  buscar(url: string, opcoes?: RequestInit): Promise<Response>
  /** Abre a página por cima do aplicativo, no navegador da pessoa. */
  abrirPagina(endereco: string): Promise<void>
  /** Guarda o idioma e abre o aplicativo de novo. */
  mudarIdioma(idioma: Idioma): Promise<void>
  /** Falhas que não têm uma ação da pessoa esperando a resposta. */
  aoFalhar(erro: string): void
  /** O login feito no navegador é de outra conta da pessoa. Falta ela confirmar com `juntarContas`. */
  aoPrecisarJuntar(): void
  versao: string
  /** Novidades da versão aberta. */
  novidades: string[]
  anteriores: VersaoAnterior[]
  atualizador: MotorDeAtualizacao
  abrirSoquete?(endereco: string): WebSocket
  /** Falso com o aplicativo em segundo plano, quando nada deve gastar bateria. */
  visivel?(): boolean
}

class ErroServidor extends Error {
  constructor(
    mensagem: string,
    readonly sessaoVencida = false,
    readonly juntar = false,
    readonly status?: number
  ) {
    super(mensagem)
  }
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')

async function criarDesafio(): Promise<{ verificador: string; desafio: string }> {
  const verificador = base64url(crypto.getRandomValues(new Uint8Array(32)))
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador))
  return { verificador, desafio: base64url(new Uint8Array(hash)) }
}

const comCorpo = (method: string, corpo?: unknown): RequestInit =>
  corpo === undefined
    ? { method }
    : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }

class Avisos<T> {
  private readonly ouvintes = new Set<(valor: T) => void>()
  readonly ouvir = (avisar: (valor: T) => void) => {
    this.ouvintes.add(avisar)
    return () => void this.ouvintes.delete(avisar)
  }
  get alguemOuve(): boolean {
    return this.ouvintes.size > 0
  }
  enviar(valor: T): void {
    for (const avisar of this.ouvintes) avisar(valor)
  }
}

/** Conta, biblioteca e conquistas no celular. Faz o papel do processo principal do computador. */
export class Motor implements ApiDoCelular {
  private readonly loja: LojaSteam
  readonly anexos: Anexos
  private readonly conversas: Conversas
  readonly servidores: Servidores
  readonly administracao: Administracao
  readonly protecao: Protecao
  readonly perfis: PerfisDosAmigos
  readonly partidas: Partidas
  readonly pagina: Pagina
  readonly retro: Retro
  readonly saves: Saves
  readonly voz: Voz
  /** Durante uma chamada, os avisos continuam chegando em segundo plano. */
  private emChamada = false
  private sessao: string | null = null
  private dados: DadosDaConta | null = null
  private colecao: Colecao = {}
  private imagens: Imagens = {}
  private favoritos: string[] = []
  private provedores: Provedor[] | null = null
  private humano: string | null = null
  /** E-mail que recebeu o último código. */
  private email: string | null = null
  private amigos: ListaDeAmigos | null = null
  private musica: MusicaNoCelular | null = null
  private amigosFalharam = false
  private esperaDosAmigos: ReturnType<typeof setTimeout> | undefined
  private entrando = false
  private abrindo = false
  private nivelPronto = false
  private carregamento: Carregamento | null = null
  /** Último login recusado por ser de outra conta que dá para juntar. */
  private aJuntar: Comprovante | null = null
  private trocandoCodigo = false
  private atualizadoEm = 0
  private buscaDosJogos: ReturnType<typeof setTimeout> | undefined
  /** O servidor sabe avisar com o Kymera fechado. */
  private temAvisos = false
  private readonly atualizacao: Atualizacao
  private abriu = false
  private atualizando: Promise<Resultado> | null = null
  /** Sessão que está buscando conquistas agora. */
  private buscandoConquistas: string | null = null
  private readonly pronto: Promise<void>

  private readonly jogosMudaram = new Avisos<JogoNaTela[]>()
  private readonly contaMudou = new Avisos<ContaNaTela>()
  private readonly colecaoMudou = new Avisos<ConquistaFeita[]>()
  private readonly carregamentoMudou = new Avisos<Carregamento | null>()
  private readonly atualizacaoMudou = new Avisos<AtualizacaoNaTela>()
  private readonly amigosMudaram = new Avisos<AmigosNaTela>()
  private readonly pedidosNovos = new PedidosNovos()
  private readonly pedidoChegou = new Avisos<string>()
  readonly aoReceberPedido = this.pedidoChegou.ouvir
  private readonly anexosMudaram = new Avisos<AnexosNaTela>()
  private readonly conversasMudaram = new Avisos<ConversaNaTela[]>()
  private readonly servidoresMudaram = new Avisos<ServidorNaTela[]>()
  private readonly canalMudou = new Avisos<number>()
  private readonly vozMudou = new Avisos<EstadoDaVoz>()
  private readonly vozAvisou = new Avisos<AvisoDaVoz>()
  readonly aoMudarVoz = this.vozMudou.ouvir
  readonly aoAvisarVoz = this.vozAvisou.ouvir
  private readonly savesMudaram = new Avisos<SavesNaTela>()
  private readonly retroMudou = new Avisos<RetroNaTela>()
  readonly aoMudarRetro = this.retroMudou.ouvir
  readonly aoMudarSaves = this.savesMudaram.ouvir
  readonly aoMudarServidores = this.servidoresMudaram.ouvir
  private readonly partidasMudaram = new Avisos<PartidaNaTela[]>()
  readonly aoMudarPartidas = this.partidasMudaram.ouvir
  private readonly partidaMudou = new Avisos<string>()
  readonly aoMudarPartida = this.partidaMudou.ouvir
  private readonly partidaChegou = new Avisos<void>()
  readonly aoReceberPartida = this.partidaChegou.ouvir
  /** A partida do link ou do lembrete que abriu o Kymera. */
  private partida: string | null = null
  private readonly conviteChegou = new Avisos<void>()
  readonly aoReceberConvite = this.conviteChegou.ouvir
  /** O link de convite que abriu o Kymera. */
  private convite: string | null = null
  readonly aoMudarCanal = this.canalMudou.ouvir
  readonly aoMudarAnexos = this.anexosMudaram.ouvir
  readonly aoMudarConversas = this.conversasMudaram.ouvir
  readonly aoMudarJogos = this.jogosMudaram.ouvir
  readonly aoMudarConta = this.contaMudou.ouvir
  readonly aoMudarColecao = this.colecaoMudou.ouvir
  readonly aoMudarCarregamento = this.carregamentoMudou.ouvir
  readonly aoMudarAtualizacao = this.atualizacaoMudou.ouvir

  constructor(private readonly opcoes: Opcoes) {
    this.loja = new LojaSteam((url, o) => opcoes.buscar(url, o))
    void opcoes.celular.addListener('musicaMudou', async () => {
      await this.verMusica()
      this.amigosMudaram.enviar(this.amigosNaTela())
    })
    this.atualizacao = new Atualizacao({
      motor: opcoes.atualizador,
      // No celular, o jogo aberto é outro aplicativo e não depende do Kymera.
      jogoAberto: () => false,
      aoMudar: () => this.atualizacaoMudou.enviar(this.atualizacao.naTela())
    })
    this.anexos = new Anexos({
      pedir: (metodo, caminho, corpo) => this.pedirComSessao(metodo, caminho, corpo),
      buscar: (url, o) => opcoes.buscar(url, o),
      aoMudar: (anexos) => this.anexosMudaram.enviar(anexos)
    })
    this.conversas = new Conversas({
      pedir: (metodo, caminho, corpo) => this.pedirComSessao(metodo, caminho, corpo),
      aoSaberAnexos: (recursos) => this.anexos.receber(recursos),
      aoMudar: (conversas) => this.conversasMudaram.enviar(conversas),
      aoTerFirebase: (firebase) => {
        this.temAvisos = true
        // Sem os serviços do Google, o celular só recebe com o Kymera aberto.
        opcoes.celular
          .ligarAvisos({ servidor: opcoes.servidor, firebase })
          .catch((erro) => console.error('Avisos:', erro))
      },
      aoOuvir: (aviso) => {
        if (aviso.tipo === 'amigos') {
          void this.atualizarAmigos()
          // Sem a amizade, a conversa some.
          return void this.conversas.buscar()
        }
        this.servidores.ouvir(aviso)
        this.voz.ouvirAviso(aviso)
        this.partidas.ouvir(aviso)
      },
      aoConectar: () => {
        void this.atualizarAmigos()
        this.servidores.conectou()
        this.partidas.conectou()
      },
      abrirSoquete: opcoes.abrirSoquete
    })
    this.voz = new Voz({
      pedir: (metodo, caminho, corpo) => this.pedirComSessao(metodo, caminho, corpo),
      aoMudar: (estado) => this.vozMudou.enviar(estado),
      aoAvisar: (aviso) => this.vozAvisou.enviar(aviso)
    })
    this.servidores = new Servidores({
      voz: this.voz,
      pedir: (metodo, caminho, corpo) => this.pedirComSessao(metodo, caminho, corpo),
      aoMudar: (servidores) => this.servidoresMudaram.enviar(servidores),
      aoMudarCanal: (canal) => this.canalMudou.enviar(canal),
      seguir: (canais) => this.conversas.seguir(canais),
      capa: capaNaSteam
    })
    this.administracao = new Administracao({
      pedir: (metodo, caminho, corpo) => this.pedirComSessao(metodo, caminho, corpo)
    })
    this.perfis = new PerfisDosAmigos({
      pedir: (metodo, caminho, corpo) => this.pedirComSessao(metodo, caminho, corpo),
      imagens: (appId) => this.imagensDoJogo(appId),
      icone: enderecoDoIconeDoPerfil,
      celular: true
    })
    this.protecao = new Protecao({
      pedir: (metodo, caminho, corpo) => this.pedirComSessao(metodo, caminho, corpo),
      aoMudarBloqueios: () => {
        void this.atualizarAmigos()
        void this.conversas.buscar()
        this.servidores.conectou()
      }
    })
    this.partidas = new Partidas({
      pedir: (metodo, caminho, corpo) => this.pedirComSessao(metodo, caminho, corpo),
      aoMudar: (partidas) => {
        this.partidasMudaram.enviar(partidas)
        // O Android avisa mesmo com o Kymera fechado.
        const lembretes = partidas
          .filter((p) => p.lembrar && p.vai)
          .map((p) => ({ codigo: p.codigo, titulo: p.nome, jogo: p.jogo.nome, quando: Date.parse(p.quando) }))
        opcoes.celular.marcarLembretes({ lembretes }).catch((erro) => console.error('Lembretes:', erro))
      },
      aoMudarPartida: (codigo) => this.partidaMudou.enviar(codigo),
      jogos: () => (this.dados?.jogos ?? []).map(({ nome, appId }) => ({ nome, appId })),
      soSteam: true,
      imagens: (appId) => this.imagensDoJogo(appId)
    })
    this.pagina = new Pagina({
      loja: this.loja,
      pedir: (metodo, caminho, corpo) => this.pedirComSessao(metodo, caminho, corpo),
      achar: (id) => {
        const jogo = this.jogosNaTela().find((j) => j.id === id)
        return jogo ? { nome: jogo.nome, appId: jogo.origem === 'steam' ? this.appId(id) : null } : null
      },
      // Quem lê o save é o computador. Aqui chega o que ele guardou no Drive.
      doSave: async (id) => this.saves.progresso.find((p) => p.chave === id)?.doSave ?? null,
      // As páginas da Steam abrem no aplicativo dela, se a pessoa o tiver.
      abrir: (endereco) => opcoes.celular.abrirFora({ endereco })
    })
    this.retro = new Retro({
      versao: opcoes.versao,
      buscar: (url, o) => opcoes.buscar(url, o),
      conta: (metodo, caminho, corpo) => this.pedirComSessao(metodo, caminho, corpo),
      abrir: (endereco) => opcoes.celular.abrirFora({ endereco }),
      aoMudar: (retro) => {
        this.retroMudou.enviar(retro)
        this.colecaoMudou.enviar(this.colecaoNaTela())
      }
    })
    this.saves = new Saves({
      guarda: opcoes.guarda,
      buscar: opcoes.buscar,
      pedir: (metodo, caminho, corpo) => this.pedirComSessao(metodo, caminho, corpo),
      abrirGoogle: () => this.abrirNoNavegador('/drive/ligar', {}, 'drive'),
      cancelar: () => opcoes.guarda.apagar('login'),
      aoMudar: (saves) => this.savesMudaram.enviar(saves),
      aoMudarProgresso: () => {
        this.jogosMudaram.enviar(this.jogosNaTela())
        this.colecaoMudou.enviar(this.colecaoNaTela())
      }
    })
    this.pronto = this.carregar().catch((erro) => console.error('Dados guardados:', erro))
  }

  // Conta

  async verConta(): Promise<ContaNaTela> {
    await this.pronto
    return this.contaNaTela()
  }

  /** Pergunta ao servidor como dá para entrar. Sem resposta, vale só a Steam. */
  async buscarProvedores(): Promise<void> {
    await this.pronto
    if (this.provedores) return
    try {
      const { provedores, drive, humano } = await this.pedir<{
        provedores: string[]
        drive?: boolean
        humano?: string | null
      }>('/entrar/opcoes', null)
      this.humano = humano ?? null
      this.saves.saberDoDrive(drive === true)
      this.provedores = PROVEDORES.filter((p) => provedores.includes(p))
      this.contaMudou.enviar(this.contaNaTela())
    } catch (erro) {
      console.error('Formas de entrar:', erro)
    }
  }

  /** Abre o navegador para entrar, ou para ligar mais um login à conta aberta. O resto acontece em `receberRetorno`, mesmo que o Android feche o aplicativo. */
  async entrar(provedor: Exclude<Provedor, 'email'>): Promise<ResultadoLogin> {
    const resultado = await this.abrirNoNavegador('/entrar', { provedor, ...(idioma() === 'en' && { idioma: 'en' }) })
    if (resultado.ok) this.mudarEntrando(true)
    return resultado
  }

  private async abrirNoNavegador(caminho: string, mais: Record<string, string>, para?: 'drive'): Promise<Resultado> {
    await this.pronto
    try {
      const { verificador, desafio } = await criarDesafio()
      await this.opcoes.guarda.gravar('login', { verificador, quando: Date.now(), para } satisfies Login)
      const parametros = new URLSearchParams({ app: 'android', ...mais, desafio })
      await this.opcoes.abrirPagina(`${this.opcoes.servidor}${caminho}?${parametros}`)
      return { ok: true }
    } catch (erro) {
      console.error('Login:', erro)
      return { ok: false, erro: t('Não foi possível abrir o navegador.') }
    }
  }

  async pedirCodigoEmail(email: string, humano: string | null): Promise<Resultado> {
    return this.tentar(async () => {
      await this.pedir('/email', null, comCorpo('POST', { email, humano }))
      this.email = email
    })
  }

  async entrarComEmail(numero: string): Promise<ResultadoLogin> {
    try {
      const { verificador, desafio } = await criarDesafio()
      const corpo = { email: this.email, numero, desafio }
      const { codigo } = await this.pedir<{ codigo: string }>('/email/conferir', null, comCorpo('POST', corpo))
      await this.concluir({ codigo, verificador })
      this.email = null
      void this.completar()
      return { ok: true }
    } catch (erro) {
      return this.falhar(erro)
    }
  }

  async juntarContas(): Promise<ResultadoLogin> {
    const comprovante = this.aJuntar
    if (!comprovante) return { ok: false, erro: t('O login venceu. Tente de novo.') }
    try {
      await this.concluir(comprovante, true)
      return { ok: true }
    } catch (erro) {
      return this.falhar(erro)
    }
  }

  async desligarLogin(provedor: Provedor): Promise<Resultado> {
    const { sessao } = this
    if (!sessao) return { ok: false, erro: t('Entre na sua conta primeiro.') }
    try {
      const { token } = await this.pedir<{ token: string }>(`/eu/logins/${provedor}`, sessao, comCorpo('DELETE'))
      await this.trocarSessao(sessao, token)
      return { ok: true }
    } catch (erro) {
      if (erro instanceof ErroServidor && erro.sessaoVencida && this.sessao === sessao) await this.sair()
      return { ok: false, erro: this.mensagem(erro) }
    }
  }

  async escolherNome(nome: string): Promise<Resultado> {
    const resultado = await this.pedirPelaPessoa('PUT', '/nome', { nome })
    return resultado.ok ? this.atualizar() : resultado
  }

  async editarPerfil(mudancas: MudancasDoPerfil): Promise<Resultado> {
    const resultado = await this.pedirPelaPessoa('PUT', '/perfil', mudancas)
    return resultado.ok ? this.atualizar() : resultado
  }

  /** Apaga a conta do servidor e tudo o que está neste celular. */
  async apagarDadosDeAmigos(): Promise<Resultado> {
    const resultado = await this.pedirPelaPessoa('DELETE', '')
    if (!resultado.ok) return resultado
    await this.saves.desligar()
    await this.retro.esquecer()
    await this.sair()
    return resultado
  }

  async cancelarEntrada(): Promise<void> {
    await this.opcoes.guarda.apagar('login')
    this.mudarEntrando(false)
  }

  /** A pessoa fechou a página. O login ainda vale, caso ela termine em outra janela. */
  paginaFechada(): void {
    if (this.trocandoCodigo) return
    this.mudarEntrando(false)
    this.saves.mudarLigando(false)
  }

  /** Um link de convite abriu o Kymera. Ele espera as telas pedirem, porque elas podem ainda não existir. */
  receberConvite(codigo: string): void {
    this.convite = codigo
    this.conviteChegou.enviar()
  }

  async pegarConvite(): Promise<string | null> {
    const convite = this.convite
    this.convite = null
    return convite
  }

  /** Um link ou um lembrete abriu uma partida. */
  receberPartida(codigo: string): void {
    this.partida = codigo
    this.partidaChegou.enviar()
  }

  async pegarPartida(): Promise<string | null> {
    const partida = this.partida
    this.partida = null
    return partida
  }

  /** Endereço com que o navegador devolve a pessoa ao aplicativo. */
  async receberRetorno(endereco: string): Promise<void> {
    // O Android pode entregar o mesmo endereço duas vezes.
    if (!endereco.startsWith(RETORNO) || this.trocandoCodigo) return
    this.trocandoCodigo = true
    try {
      await this.pronto
      const login = await this.opcoes.guarda.ler<Login>('login')
      if (!login) return
      await this.opcoes.guarda.apagar('login')
      const codigo = new URL(endereco).searchParams.get('codigo')
      if (!codigo) return
      if (login.para === 'drive') this.saves.mudarLigando(true)
      else this.mudarEntrando(true)
      if (Date.now() - login.quando > VALIDADE_LOGIN_MS) {
        throw new ErroServidor(t('O login demorou demais. Tente de novo.'))
      }
      const comprovante = { codigo, verificador: login.verificador }
      if (login.para === 'drive') {
        const resultado = await this.saves.concluir(comprovante)
        if (!resultado.ok) this.opcoes.aoFalhar(resultado.erro)
      } else await this.concluir(comprovante)
    } catch (erro) {
      if (erro instanceof ErroServidor && erro.juntar) this.opcoes.aoPrecisarJuntar()
      else this.opcoes.aoFalhar(this.mensagem(erro))
    } finally {
      this.trocandoCodigo = false
      this.mudarEntrando(false)
      this.saves.mudarLigando(false)
    }
    void this.completar()
  }

  /** Entra na conta. Quem já está em uma liga o login a ela. */
  private async concluir(comprovante: Comprovante, juntar = false): Promise<void> {
    this.aJuntar = null
    const { sessao } = this
    const pedido = comCorpo('POST', { ...comprovante, ...(juntar && { juntar }) })
    if (sessao) {
      try {
        const { token } = await this.pedir<{ token: string }>('/eu/logins', sessao, pedido)
        return await this.trocarSessao(sessao, token)
      } catch (erro) {
        if (erro instanceof ErroServidor && erro.juntar) this.aJuntar = comprovante
        if (erro instanceof ErroServidor && erro.sessaoVencida && this.sessao === sessao) await this.sair()
        throw erro
      }
    }
    this.mudarAbrindo(true)
    try {
      const { token } = await this.pedir<{ token: string }>('/sessao', null, pedido)
      let faltamJogos = false
      const novos = await this.buscarConta(token, () => (faltamJogos = true))
      const { steamId } = novos.perfil
      if (steamId === null || steamId !== this.dados?.perfil.steamId) await this.esquecer()
      this.favoritos = await this.lerFavoritos(novos.perfil.id)
      await this.opcoes.celular.gravarSessao({ sessao: token })
      this.sessao = token
      this.nivelPronto = false
      this.receberConta(novos)
      if (faltamJogos) this.insistirNosJogos(token)
    } finally {
      this.mudarAbrindo(false)
    }
  }

  /** Busca os jogos de novo a cada minuto, até a Steam responder ou a pessoa sair. */
  private insistirNosJogos(sessao: string): void {
    // Quem sai do Kymera e volta também busca de novo.
    this.atualizadoEm = 0
    clearTimeout(this.buscaDosJogos)
    this.buscaDosJogos = setTimeout(async () => {
      if (this.sessao !== sessao || this.atualizadoEm > 0) return
      if (!this.visivel() || !(await this.atualizar()).ok) this.insistirNosJogos(sessao)
    }, ESPERA_DOS_JOGOS_MS)
  }

  /** Os logins mudaram, e o servidor deu uma sessão nova. */
  private async trocarSessao(antiga: string, nova: string): Promise<void> {
    // A pessoa pode ter saído enquanto o servidor respondia.
    if (this.sessao !== antiga) return
    await this.opcoes.celular.gravarSessao({ sessao: nova })
    this.sessao = nova
    const resultado = await this.atualizarAgora()
    if (!resultado.ok) throw new ErroServidor(resultado.erro)
  }

  async sair(): Promise<void> {
    await this.opcoes.celular.apagarSessao()
    await this.esquecer()
    this.avisarTudo()
    void this.buscarProvedores()
  }

  /** Busca de novo o perfil e os jogos. */
  atualizar(): Promise<Resultado> {
    this.atualizando ??= this.atualizarAgora().finally(() => (this.atualizando = null))
    return this.atualizando
  }

  /** Chamado ao abrir o aplicativo e ao voltar para ele. */
  async aoVoltar(): Promise<void> {
    await this.pronto
    if (this.abriu) void this.atualizacao.procurarDeNovo()
    else void this.atualizacao.procurar()
    this.abriu = true
    if (!this.sessao) return this.buscarProvedores()
    this.ligarAvisosNaHora(this.visivel())
    if (this.amigosMudaram.alguemOuve) void this.atualizarAmigos()
    void this.retro.atualizarSeVelho()
    if (Date.now() - this.atualizadoEm > VALIDADE_MS) await this.atualizar()
    else await this.completar()
  }

  /** Em segundo plano, nada fica ligado à internet. */
  aoEsconder(): void {
    // Os que chegarem agora aparecem na notificação do Android.
    this.pedidosNovos.esquecer()
    if (this.emChamada) return
    this.conversas.pausar()
    this.servidores.pausar()
    this.partidas.pausar()
  }

  private async atualizarAgora(): Promise<Resultado> {
    await this.pronto
    const { sessao } = this
    if (!sessao) return { ok: true }
    try {
      const novos = await this.buscarConta(sessao)
      // A pessoa pode ter saído enquanto o servidor respondia.
      if (this.sessao !== sessao) return { ok: true }
      // As conquistas são da conta da Steam, que pode ter mudado.
      if (novos.perfil.steamId !== this.dados?.perfil.steamId) {
        this.colecao = {}
        this.nivelPronto = false
      } else novos.conquistas = this.dados.conquistas
      this.receberConta(novos)
      void this.completar()
      return { ok: true }
    } catch (erro) {
      if (erro instanceof ErroServidor && erro.sessaoVencida && this.sessao === sessao) await this.sair()
      // Sem internet, vale o que já se sabe.
      this.mostrarNivel()
      return { ok: false, erro: this.mensagem(erro) }
    }
  }

  // Chamadas

  /** Mantém a chamada viva com o Kymera em segundo plano. Nulo quando ela termina. */
  async mudarSala(sala: string | null): Promise<void> {
    this.emChamada = sala !== null
    const { celular } = this.opcoes
    if (sala !== null) return celular.comecarChamada({ sala })
    await celular.terminarChamada()
    if (!this.visivel()) this.aoEsconder()
  }

  // Biblioteca

  async listarJogos(): Promise<JogoNaTela[]> {
    await this.pronto
    return this.jogosNaTela()
  }

  async favoritarJogo(id: string, favorito: boolean): Promise<Resultado> {
    this.favoritos = this.favoritos.filter((f) => f !== id)
    if (favorito) this.favoritos.push(id)
    this.salvar(chaveDosFavoritos(this.dados?.perfil.id), this.favoritos)
    this.jogosMudaram.enviar(this.jogosNaTela())
    return { ok: true }
  }

  /** Abre a página do jogo no aplicativo da Steam, ou no navegador de quem não o tem. */
  async abrirJogo(id: string): Promise<Resultado> {
    try {
      await this.opcoes.celular.abrirFora({ endereco: `https://store.steampowered.com/app/${this.appId(id)}` })
      return { ok: true }
    } catch {
      return { ok: false, erro: t('Não foi possível abrir a Steam.') }
    }
  }

  // Conquistas

  async verColecao(): Promise<ConquistaFeita[]> {
    await this.pronto
    return this.colecaoNaTela()
  }

  async verCarregamento(): Promise<Carregamento | null> {
    return this.carregamento
  }

  async verConquistas(id: string): Promise<ResultadoConquistas> {
    const doComputador = this.saves.progresso.find((p) => p.chave === id)
    if (doComputador) return { ok: true, conquistas: conquistasNaTela(doComputador) }
    const { sessao } = this
    if (!sessao) return { ok: false, erro: t('Entre na sua conta para ver as conquistas.') }
    try {
      return { ok: true, conquistas: (await this.listarConquistas(this.appId(id), sessao)).conquistas }
    } catch (erro) {
      if (erro instanceof ErroServidor && erro.sessaoVencida && this.sessao === sessao) await this.sair()
      return { ok: false, erro: this.mensagem(erro) }
    }
  }

  /** `comRaridade` é falso quando a Steam não disse a raridade, ou quando nem foi consultada. */
  private async listarConquistas(
    appId: string,
    sessao: string,
    pedirRaridade = true
  ): Promise<{ conquistas: ConquistaNaTela[]; comRaridade: boolean }> {
    const [{ conquistas }, raridades] = await Promise.all([
      this.pedir<{ conquistas: Omit<ConquistaNaTela, 'raridade'>[] }>(`/eu/conquistas/${appId}`, sessao),
      pedirRaridade ? this.loja.raridades(appId).catch(() => null) : null
    ])
    return {
      conquistas: conquistas.map((c) => ({
        ...c,
        icone: c.icone && enderecoDoIcone(appId, c.icone),
        raridade: (c.nome !== null && raridades?.get(c.nome)) || null
      })),
      comRaridade: raridades !== null
    }
  }

  /** Busca aos poucos o que falta: capas, contagens e cada conquista. Para em segundo plano. */
  private async completar(): Promise<void> {
    const { sessao } = this
    if (!sessao || this.buscandoConquistas === sessao) return
    void this.saves.atualizarSeLigado()
    this.buscandoConquistas = sessao
    const continuar = () => this.sessao === sessao && this.visivel()
    const conquistas = async () => {
      await this.contarConquistas(sessao, continuar)
      await this.completarColecao(sessao, continuar)
      if (this.buscandoConquistas === sessao) this.mudarCarregamento(null)
    }
    await Promise.all([this.completarImagens(continuar), conquistas()])
    if (this.buscandoConquistas === sessao) this.buscandoConquistas = null
  }

  private mudarCarregamento(carregamento: Carregamento | null): void {
    this.carregamento = carregamento
    this.carregamentoMudou.enviar(carregamento)
  }

  private mostrarNivel(): void {
    if (this.nivelPronto) return
    this.nivelPronto = true
    this.contaMudou.enviar(this.contaNaTela())
  }

  private async completarImagens(continuar: () => boolean): Promise<void> {
    const vencidas = this.maisJogados().filter(
      ({ appId }) => !(Date.now() - (this.imagens[appId]?.quando ?? 0) < VALIDADE_CAPAS_MS)
    )
    for (let i = 0; i < vencidas.length && continuar(); i += CAPAS_POR_VEZ) {
      const parte = vencidas.slice(i, i + CAPAS_POR_VEZ)
      const itens = await Promise.all(parte.map(({ appId }) => this.loja.item(appId).catch(() => null)))
      if (!continuar()) return
      const novas = { ...this.imagens }
      itens.forEach((item, n) => {
        if (!item) return
        const { appId } = parte[n]!
        novas[appId] = {
          capa: item.capa ?? capaNaSteam(appId),
          arte: item.arte ?? `${IMAGENS_STEAM}/${appId}/library_hero.jpg`,
          quando: Date.now()
        }
      })
      this.imagens = novas
      this.salvar('imagens', novas)
      this.jogosMudaram.enviar(this.jogosNaTela())
    }
  }

  /** Elas aparecem juntas no fim, para o nível não ir subindo na tela. */
  private async contarConquistas(sessao: string, continuar: () => boolean): Promise<void> {
    const pendentes = this.maisJogados().filter(
      (j) => j.minutosJogados > 0 && this.dados?.conquistas[j.appId]?.minutosJogados !== j.minutosJogados
    )
    const novas: DadosDaConta['conquistas'] = {}
    let falhou = false
    const mostrar = () => {
      const feitos = Object.keys(novas).length
      if (pendentes.length > 0) this.mudarCarregamento({ etapa: 'contagem', feitos, total: pendentes.length })
    }
    const consultar = async (parte: JogoDaConta[]): Promise<boolean> => {
      if (!continuar()) return false
      try {
        const { conquistas } = await this.pedir<{ conquistas: Record<string, Conquistas | null> }>(
          `/eu/conquistas?jogos=${parte.map((j) => j.appId).join(',')}`,
          sessao
        )
        for (const { appId, minutosJogados } of parte) {
          // Quem ficou de fora da resposta é consultado de novo.
          const doJogo = conquistas[appId]
          if (doJogo !== undefined) {
            novas[appId] = { minutosJogados, feitas: doJogo?.feitas ?? 0, total: doJogo?.total ?? 0 }
          }
        }
        if (this.sessao === sessao) mostrar()
      } catch (erro) {
        // O perfil funciona sem as conquistas, então a falha não vira aviso.
        console.error('Conquistas:', erro)
        falhou = true
      }
      return !falhou
    }
    mostrar()
    await emParalelo(emPartes(pendentes, JOGOS_POR_PEDIDO), PEDIDOS_JUNTOS, consultar)
    // A Steam às vezes falha em alguns jogos. Sem eles, o nível apareceria menor.
    const semResposta = pendentes.filter(({ appId }) => !novas[appId])
    if (!falhou) await emParalelo(emPartes(semResposta, JOGOS_POR_PEDIDO), PEDIDOS_JUNTOS, consultar)
    // Em segundo plano a contagem para no meio, e recomeça quando a pessoa volta.
    if (!this.dados || !continuar()) return
    if (Object.keys(novas).length > 0) {
      this.dados = { ...this.dados, conquistas: { ...this.dados.conquistas, ...novas } }
      this.salvar('conta', this.dados)
      this.jogosMudaram.enviar(this.jogosNaTela())
    }
    this.mostrarNivel()
  }

  private async completarColecao(sessao: string, continuar: () => boolean): Promise<void> {
    const feitasEm = (appId: string) => this.dados?.conquistas[appId]?.feitas ?? 0
    const faltam = this.maisJogados().filter(
      ({ appId }) => feitasEm(appId) > 0 && this.colecao[appId]?.feitas !== feitasEm(appId)
    )
    let feitos = 0
    let falhas = 0
    let novos = 0
    let semRaridade = 0
    const guardar = () => {
      this.salvar('colecao', this.colecao)
      this.colecaoMudou.enviar(this.colecaoNaTela())
    }
    const mostrar = () => {
      if (faltam.length > 0) this.mudarCarregamento({ etapa: 'detalhes', feitos, total: faltam.length })
    }
    if (!continuar()) return
    mostrar()
    await emParalelo(faltam, JOGOS_JUNTOS, async ({ appId }) => {
      if (!continuar()) return false
      const feitas = feitasEm(appId)
      try {
        // Cada falha pode ser uma espera longa, então os outros jogos seguem sem a raridade.
        const pedirRaridade = semRaridade < FALHAS_SEGUIDAS
        const { conquistas, comRaridade } = await this.listarConquistas(appId, sessao, pedirRaridade)
        semRaridade = comRaridade ? 0 : semRaridade + 1
        if (this.sessao !== sessao) return false
        const lista = conquistas.flatMap(({ nome, descricao, icone, feita, feitaEm, raridade }) =>
          feita && nome !== null ? [{ nome, descricao, icone, feitaEm, raridade }] : []
        )
        // Sem a raridade, o jogo é consultado de novo na próxima vez.
        this.colecao = { ...this.colecao, [appId]: { feitas: comRaridade ? feitas : -1, lista } }
        falhas = 0
        feitos++
        mostrar()
        // O primeiro aparece logo, para a tela não ficar vazia.
        if (++novos === 1 || novos % JOGOS_POR_AVISO === 0) guardar()
        return true
      } catch {
        return ++falhas < FALHAS_SEGUIDAS
      }
    })
    if (this.sessao === sessao && novos % JOGOS_POR_AVISO !== 0) guardar()
  }

  // Amigos

  async verAmigos(): Promise<AmigosNaTela> {
    await this.pronto
    await this.verMusica()
    void this.atualizarAmigos()
    return this.amigosNaTela()
  }

  /** A lista só é buscada enquanto há uma tela mostrando os amigos. */
  readonly aoMudarAmigos = (avisar: (amigos: AmigosNaTela) => void) => {
    const parar = this.amigosMudaram.ouvir(avisar)
    return () => {
      parar()
      if (!this.amigosMudaram.alguemOuve) clearTimeout(this.esperaDosAmigos)
    }
  }

  adicionarAmigo(codigo: string): Promise<Resultado> {
    return this.mudarAmigos('POST', '/amigos', { codigo })
  }

  aceitarAmigo(id: string): Promise<Resultado> {
    return this.mudarAmigos('PUT', `/amigos/${encodeURIComponent(id)}`)
  }

  desfazerAmigo(id: string): Promise<Resultado> {
    return this.mudarAmigos('DELETE', `/amigos/${encodeURIComponent(id)}`)
  }

  trocarCodigo(): Promise<Resultado> {
    return this.mudarAmigos('POST', '/codigo')
  }

  copiarCodigo(): Promise<void> {
    return this.copiarTexto(this.amigos?.codigo ?? '')
  }

  copiarTexto(texto: string): Promise<void> {
    return navigator.clipboard.writeText(texto)
  }

  private async mudarAmigos(metodo: string, caminho: string, corpo?: unknown): Promise<Resultado> {
    const resultado = await this.pedirPelaPessoa(metodo, caminho, corpo)
    // Mesmo com uma recusa, a lista pode estar velha.
    await this.atualizarAmigos()
    return resultado
  }

  /** Só lê. Quem fala com o servidor sobre o jogo aberto é o computador ou o serviço nativo do celular. */
  private async atualizarAmigos(): Promise<void> {
    const { sessao } = this
    clearTimeout(this.esperaDosAmigos)
    if (!sessao || !this.visivel()) return
    try {
      const amigos = await this.pedir<ListaDeAmigos>('/eu/amigos', sessao)
      if (this.sessao !== sessao) return
      this.amigos = amigos
      this.amigosFalharam = false
    } catch (erro) {
      if (this.sessao !== sessao) return
      if (erro instanceof ErroServidor && erro.sessaoVencida) {
        await this.sair()
        return
      }
      console.error('Amigos:', erro)
      this.amigosFalharam = true
    }
    this.amigosMudaram.enviar(this.amigosNaTela())
    // Uma resposta que chega depois de o Kymera ir para segundo plano não vale como a primeira lista.
    if (!this.amigosFalharam && this.visivel()) for (const { nome } of this.pedidosNovos.receber(this.amigos?.recebidos ?? [])) this.pedidoChegou.enviar(nome)
    clearTimeout(this.esperaDosAmigos)
    if (this.amigosMudaram.alguemOuve) {
      this.esperaDosAmigos = setTimeout(() => void this.atualizarAmigos(), INTERVALO_DOS_AMIGOS_MS)
    }
  }

  /** De um jogo que pode não estar na conta da pessoa. */
  private async imagensDoJogo(appId: string): Promise<{ capa: string; arte: string }> {
    const guardada = this.imagens[appId]
    if (guardada) return guardada
    const item = await this.loja.item(appId).catch(() => null)
    return {
      capa: item?.capa ?? capaNaSteam(appId),
      arte: item?.arte ?? `${IMAGENS_STEAM}/${appId}/library_hero.jpg`
    }
  }

  private amigosNaTela(): AmigosNaTela {
    const { codigo = '', amigos = [], recebidos = [], enviados = [] } = this.amigos ?? {}
    return {
      situacao: this.amigosFalharam ? 'sem-conexao' : this.amigos ? 'pronta' : 'carregando',
      // O modo é escolhido em cada computador. Nenhuma tela do celular o mostra.
      modo: 'visivel',
      codigo,
      musica: {
        mostrar: this.musica?.ligado ?? false,
        tocando: this.musica?.tocando ?? null,
        escondida: this.musica?.invisivel ?? false,
        semSinal: this.musica?.ligado === true && !this.musica.ouviu
      },
      amigos: amigos.map(({ estado, jogo, musica, ...pessoa }) => ({
        ...pessoa,
        descricao: pessoa.descricao ?? '',
        // Sem conexão, não dá para saber quem está online.
        estado: this.amigosFalharam ? 'offline' : estado,
        jogo:
          jogo && !this.amigosFalharam
            ? {
                nome: jogo.nome,
                capa: jogo.appId && capaNaSteam(jogo.appId),
                ...(jogo.noCelular && { noCelular: true })
              }
            : null,
        musica: this.amigosFalharam ? null : (musica ?? null)
      })),
      recebidos,
      enviados
    }
  }

  // Conversas

  async verConversas(): Promise<ConversaNaTela[]> {
    return this.conversas.naTela()
  }

  lerConversa(amigo: string, antes?: number) {
    return this.conversas.ler(amigo, antes)
  }

  enviarMensagem(amigo: string, mensagem: MensagemNova, chave: string) {
    return this.conversas.enviar(amigo, mensagem, chave)
  }

  marcarLida(amigo: string, ate: number): Promise<Resultado> {
    return this.conversas.marcarLida(amigo, ate)
  }

  apagarMensagem(id: number): Promise<Resultado> {
    return this.conversas.apagar(id)
  }

  reagirNaConversa(mensagem: number, emoji: string, por: boolean): Promise<Resultado> {
    return this.conversas.reagir(mensagem, emoji, por)
  }

  /** `null` se o servidor ainda não tiver como avisar. */
  async verAvisos(): Promise<{ permitidos: boolean } | null> {
    return this.temAvisos ? this.opcoes.celular.verAvisos() : null
  }

  /** Pergunta na primeira conversa, quando a pessoa entende para que serve. */
  async pedirAvisos(): Promise<void> {
    const { guarda, celular } = this.opcoes
    if (!this.temAvisos || (await guarda.ler('avisos-pedidos'))) return
    await guarda.gravar('avisos-pedidos', true)
    await celular.pedirAvisos()
  }

  configurarAvisos(): Promise<void> {
    return this.opcoes.celular.configurarAvisos()
  }

  // Versões

  async verAtualizacao(): Promise<AtualizacaoNaTela> {
    return this.atualizacao.naTela()
  }

  procurarAtualizacao(): Promise<Resultado> {
    return this.atualizacao.procurar()
  }

  /** Verificação de rotina, com o aplicativo na tela. */
  procurarAtualizacaoDeNovo(): Promise<void> {
    return this.atualizacao.procurarDeNovo()
  }

  baixarAtualizacao(): Promise<Resultado> {
    return this.atualizacao.baixar()
  }

  instalarAtualizacao(): Promise<Resultado> {
    return this.atualizacao.instalar()
  }

  async verNovidades(): Promise<NovidadesNaTela> {
    const { guarda, versao, novidades, anteriores } = this.opcoes
    const vista = await guarda.ler<string>('novidades')
    // Para quem acabou de instalar, tudo é novo: não há o que contar.
    if (vista === null) await this.novidadesVistas()
    return { versao, itens: novidades, anteriores, mostrar: vista !== null && vista !== versao }
  }

  novidadesVistas(): Promise<void> {
    return this.opcoes.guarda.gravar('novidades', this.opcoes.versao)
  }

  async mudarIdioma(idioma: Idioma): Promise<void> {
    // Os nomes das conquistas vêm da Steam no idioma da pessoa.
    await this.opcoes.guarda.apagar('colecao')
    await this.opcoes.mudarIdioma(idioma)
  }

  // Jogos do celular

  async listarJogosDoCelular(): Promise<JogoDaPlayStore[]> {
    const { jogos } = await this.opcoes.celular.listarJogos()
    return jogos.sort((a, b) => a.nome.localeCompare(b.nome, localidade()))
  }

  async abrirJogoDoCelular(pacote: string): Promise<Resultado> {
    try {
      await this.opcoes.celular.abrirJogo({ pacote })
      return { ok: true }
    } catch {
      return { ok: false, erro: t('Esse jogo não está mais no celular.') }
    }
  }

  async abrirPlayStore(): Promise<Resultado> {
    try {
      await this.opcoes.celular.abrirFora({ endereco: 'https://play.google.com/store/games' })
      return { ok: true }
    } catch {
      return { ok: false, erro: t('Não foi possível abrir a Play Store.') }
    }
  }

  verJogoAberto(): Promise<JogoAbertoNoCelular> {
    return this.opcoes.celular.verJogoAberto()
  }

  pedirAcessoAoUso(): Promise<void> {
    return this.opcoes.celular.pedirAcessoAoUso()
  }

  async mostrarJogoAberto(mostrar: boolean): Promise<void> {
    if (mostrar) return this.opcoes.celular.ligarJogoAberto({ servidor: this.opcoes.servidor })
    await this.opcoes.celular.desligarJogoAberto()
    // Para o jogo sumir na hora. Sem internet, o servidor o esquece em 7 minutos.
    await this.pedirPelaPessoa('POST', '/celular', { jogo: null })
  }

  private async verMusica(): Promise<void> {
    this.musica = await this.opcoes.celular.verMusica().catch(() => null)
  }

  async mostrarMusica(mostrar: boolean): Promise<Resultado> {
    try {
      if (mostrar) await this.opcoes.celular.ligarMusica({ servidor: this.opcoes.servidor })
      else await this.opcoes.celular.desligarMusica()
    } catch (erro) {
      console.error('Música:', erro)
      return { ok: false, erro: t('Não foi possível salvar a sua escolha.') }
    }
    await this.verMusica()
    this.amigosMudaram.enviar(this.amigosNaTela())
    // Para a música sumir na hora. Sem internet, o servidor a esquece quando ela acabar.
    if (!mostrar) await this.pedirPelaPessoa('POST', '/musica', { musica: null })
    return { ok: true }
  }

  async ouvirMusica(musica: Musica): Promise<Resultado> {
    try {
      await this.opcoes.celular.abrirFora({ endereco: enderecoDaMusica(musica) })
      return { ok: true }
    } catch {
      return { ok: false, erro: t('Não foi possível abrir o Spotify.') }
    }
  }

  // Dentro do motor

  private visivel(): boolean {
    return this.opcoes.visivel?.() ?? true
  }

  private async pedirPelaPessoa(metodo: string, caminho: string, corpo?: unknown): Promise<Resultado> {
    const resposta = await this.pedirComSessao(metodo, caminho, corpo)
    return resposta.ok ? { ok: true } : { ok: false, erro: resposta.erro }
  }

  private async pedirComSessao<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>> {
    const { sessao } = this
    if (!sessao) return { ok: false, erro: t('Entre na sua conta primeiro.') }
    try {
      return { ok: true, dados: await this.pedir<T>(`/eu${caminho}`, sessao, comCorpo(metodo, corpo)) }
    } catch (erro) {
      if (erro instanceof ErroServidor && erro.sessaoVencida && this.sessao === sessao) await this.sair()
      const status = erro instanceof ErroServidor ? erro.status : undefined
      return { ok: false, erro: this.mensagem(erro), ...(status !== undefined && { status }) }
    }
  }

  private async tentar(acao: () => Promise<unknown>): Promise<Resultado> {
    try {
      await acao()
      return { ok: true }
    } catch (erro) {
      return { ok: false, erro: this.mensagem(erro) }
    }
  }

  private async carregar(): Promise<void> {
    const { guarda, celular } = this.opcoes
    const { sessao } = await celular.lerSessao()
    // Sem a sessão, o que estiver guardado é de quem já saiu.
    if (!sessao) return
    const [dados, colecao, imagens] = await Promise.all([
      guarda.ler<DadosDaConta>('conta'),
      guarda.ler<Colecao>('colecao'),
      guarda.ler<Imagens>('imagens')
    ])
    this.sessao = sessao
    this.dados = dados
    this.nivelPronto = Object.keys(dados?.conquistas ?? {}).length > 0
    this.colecao = colecao ?? {}
    this.imagens = imagens ?? {}
    this.favoritos = await this.lerFavoritos(dados?.perfil.id)
    this.saves.usarConta(dados?.perfil.id ?? null)
    this.usarRetro(dados?.perfil.id ?? null)
  }

  /** Os favoritos só existem neste celular, então cada conta acha os seus ao entrar de novo. */
  private async lerFavoritos(conta: string | undefined): Promise<string[]> {
    const { guarda } = this.opcoes
    const daConta = await guarda.ler<string[]>(chaveDosFavoritos(conta))
    return daConta ?? (await guarda.ler<string[]>('favoritos')) ?? []
  }

  /** O aplicativo não entra em backups, e os dados dele só ele lê. Por isso a chave fica junto. */
  private usarRetro(conta: string | null): void {
    const { guarda } = this.opcoes
    const chave = `retro-${conta}`
    void this.retro.usar(
      conta,
      conta === null
        ? null
        : {
            ler: () => guarda.ler<DadosDoRetro>(chave),
            gravar: (dados) => guarda.gravar(chave, dados),
            apagar: () => guarda.apagar(chave)
          }
    )
  }

  private receberConta(dados: DadosDaConta): void {
    this.dados = dados
    // Até a versão 0.19.0, os favoritos não diziam de qual conta eram.
    if (dados.perfil.id) {
      this.salvar(chaveDosFavoritos(dados.perfil.id), this.favoritos)
      void this.opcoes.guarda.apagar('favoritos')
    }
    this.atualizadoEm = Date.now()
    this.salvar('conta', dados)
    this.saves.usarConta(dados.perfil.id ?? null)
    this.usarRetro(dados.perfil.id ?? null)
    this.partidas.jogosMudaram()
    this.avisarTudo()
  }

  private async esquecer(): Promise<void> {
    // Sem saber de quem são, os favoritos não podem ficar para a próxima conta.
    const semDono = this.dados !== null && !this.dados.perfil.id
    this.sessao = null
    this.aJuntar = null
    this.dados = null
    this.mudarCarregamento(null)
    this.colecao = {}
    this.imagens = {}
    this.favoritos = []
    this.amigos = null
    this.pedidosNovos.esquecer()
    this.musica = null
    this.amigosFalharam = false
    this.atualizadoEm = 0
    this.saves.usarConta(null)
    this.usarRetro(null)
    await Promise.all(
      ['conta', 'colecao', 'imagens', ...(semDono ? ['favoritos'] : [])].map((chave) => this.opcoes.guarda.apagar(chave))
    )
  }

  private salvar(chave: string, valor: unknown): void {
    this.opcoes.guarda.gravar(chave, valor).catch((erro) => console.error('Não foi possível salvar:', erro))
  }

  private ligarAvisosNaHora(ligado: boolean): void {
    this.conversas.ligar(ligado)
    this.servidores.ligar(ligado)
    this.partidas.ligar(ligado)
  }

  private avisarTudo(): void {
    if (this.sessao === null || this.visivel()) this.ligarAvisosNaHora(this.sessao !== null)
    this.contaMudou.enviar(this.contaNaTela())
    this.jogosMudaram.enviar(this.jogosNaTela())
    this.colecaoMudou.enviar(this.colecaoNaTela())
  }

  private mudarAbrindo(abrindo: boolean): void {
    this.abrindo = abrindo
    this.contaMudou.enviar(this.contaNaTela())
  }

  private mudarEntrando(entrando: boolean): void {
    if (this.entrando === entrando) return
    this.entrando = entrando
    this.contaMudou.enviar(this.contaNaTela())
  }

  private contaNaTela(): ContaNaTela {
    const perfil = this.dados?.perfil
    return {
      id: perfil?.id ?? null,
      disponivel: true,
      entrando: this.entrando,
      abrindo: this.abrindo,
      provedores: this.provedores ?? ['steam'],
      humano: this.humano,
      logins: perfil?.logins ?? [],
      semNome: perfil?.semNome ?? false,
      nome: perfil?.nome ?? null,
      avatar: perfil?.avatar ?? null,
      fotoEscolhida: perfil?.fotoEscolhida ?? false,
      descricao: perfil?.descricao ?? '',
      fundo: perfil?.fundo ?? null,
      administra: perfil?.administra ?? false,
      assinatura: perfil?.assinatura ?? null,
      verificacao: perfil?.verificacao ?? null,
      jogosPrivados: this.dados?.jogos === null,
      // Sem a Steam, não há conquistas para contar.
      nivelPronto: this.nivelPronto || !perfil?.steamId
    }
  }

  private jogosNaTela(): JogoNaTela[] {
    const favoritos = new Set(this.favoritos)
    const daSteam = (this.dados?.jogos ?? []).map(({ appId, nome, minutosJogados, ultimaVez }): JogoNaTela => {
      const id = PREFIXO_STEAM + appId
      const contagem = this.dados?.conquistas[appId]
      return {
        id,
        origem: 'steam',
        nome,
        segundosJogados: minutosJogados * 60,
        ultimaVez,
        adicionadoEm: '',
        rodando: false,
        instalado: false,
        capa: this.imagens[appId]?.capa ?? null,
        arte: this.imagens[appId]?.arte ?? null,
        favorito: favoritos.has(id),
        conquistas: contagem?.total ? { feitas: contagem.feitas, total: contagem.total } : null
      }
    })
    // Os de fora da Steam ficam no computador. Aqui aparece o progresso que ele guardou no Drive.
    const doComputador = this.saves.progresso.map(
      (total): JogoNaTela => ({
        id: total.chave,
        origem: total.origem,
        nome: total.nome,
        segundosJogados: total.segundos,
        ultimaVez: total.ultimaVez,
        adicionadoEm: '',
        rodando: false,
        instalado: false,
        capa: null,
        arte: null,
        favorito: favoritos.has(total.chave),
        conquistas: contagem(total)
      })
    )
    return [...daSteam, ...doComputador]
  }

  private colecaoNaTela(): ConquistaFeita[] {
    const daSteam = Object.entries(this.colecao).flatMap(([appId, { lista }]) =>
      // As versões até a 0.20.0 guardavam o endereço antigo dos ícones.
      lista.map((c) => ({ ...c, icone: c.icone && enderecoDoIcone(appId, c.icone), jogo: PREFIXO_STEAM + appId }))
    )
    return [...daSteam, ...this.saves.progresso.flatMap((total) => feitasNaTela(total.chave, total)), ...this.retro.colecao()]
  }

  private maisJogados(): JogoDaConta[] {
    return [...(this.dados?.jogos ?? [])].sort((a, b) => b.minutosJogados - a.minutosJogados)
  }

  private appId(id: string): string {
    return id.slice(PREFIXO_STEAM.length)
  }

  /** Com `semJogos`, a falta de resposta da Steam não impede de entrar. */
  private async buscarConta(sessao: string, semJogos?: () => void): Promise<DadosDaConta> {
    const [perfil, { jogos }] = await Promise.all([
      this.pedir<DadosDaConta['perfil']>('/eu/perfil', sessao),
      this.pedir<{ jogos: JogoDaConta[] | null }>('/eu/jogos', sessao).catch((erro) => {
        if (!semJogos || !(erro instanceof ErroServidor) || erro.status !== 502) throw erro
        semJogos()
        return { jogos: [] }
      })
    ])
    return { perfil, jogos, conquistas: {} }
  }

  private async pedir<T>(caminho: string, sessao: string | null, opcoes: RequestInit = {}): Promise<T> {
    let resposta: Response
    let corpo: unknown
    try {
      resposta = await this.opcoes.buscar(this.opcoes.servidor + caminho, {
        ...opcoes,
        headers: {
          ...opcoes.headers,
          ...(sessao && { Authorization: `Bearer ${sessao}` }),
          ...(idioma() === 'en' && { 'Kymera-Idioma': 'en' })
        }
      })
      corpo = await resposta.json()
    } catch {
      throw new ErroServidor(t('Não foi possível falar com o Kymera. Confira a internet e tente de novo.'))
    }
    if (resposta.ok) return corpo as T
    const { erro, juntar } = (corpo ?? {}) as { erro?: unknown; juntar?: unknown }
    throw new ErroServidor(
      typeof erro === 'string' ? erro : t('O servidor do Kymera falhou.'),
      resposta.status === 401,
      juntar === true,
      resposta.status
    )
  }

  private falhar(erro: unknown): { ok: false; erro: string; juntar?: boolean } {
    const juntar = erro instanceof ErroServidor && erro.juntar
    return { ok: false, erro: this.mensagem(erro), ...(juntar && { juntar }) }
  }

  private mensagem(erro: unknown): string {
    if (erro instanceof ErroServidor) return erro.message
    console.error('Conta:', erro)
    return t('Algo deu errado. Tente de novo.')
  }
}
