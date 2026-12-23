export interface InfoApp {
  versao: string
  sistema: 'windows' | 'linux' | 'outro'
  /** Só no Linux: como os jogos são abertos. */
  linux?: {
    /** O que abre os jogos de Windows, ou `null` se nada estiver instalado. */
    jogosDeWindows: string | null
    modoDesempenho: boolean
  }
}

/** Jogo adicionado pelo arquivo que o abre. */
export interface Jogo {
  id: string
  nome: string
  executavel: string
  segundosJogados: number
  /** Datas em ISO 8601. */
  ultimaVez: string | null
  adicionadoEm: string
}

export interface Conquistas {
  feitas: number
  total: number
}

export interface ConquistaNaTela {
  /** `null` nas conquistas secretas que a pessoa ainda não fez. */
  nome: string | null
  descricao: string | null
  /** Endereço do ícone, quando há um. */
  icone: string | null
  feita: boolean
  feitaEm: string | null
  /** Porcentagem de jogadores que têm a conquista, ou `null` se a Steam não disser. */
  raridade: number | null
}

/** Conquista que a pessoa já fez, de qualquer jogo. */
export interface ConquistaFeita {
  /** Id do jogo na biblioteca. */
  jogo: string
  nome: string
  descricao: string | null
  icone: string | null
  feitaEm: string | null
  raridade: number | null
}

/** O que a loja da Steam conta sobre um jogo. */
export interface SobreOJogo {
  descricao: string
  desenvolvedora: string | null
  publicadora: string | null
  /** Data em ISO 8601. */
  lancadoEm: string | null
}

export interface JogoNaTela {
  id: string
  origem: 'manual' | 'steam' | 'epic' | 'gog'
  nome: string
  segundosJogados: number
  ultimaVez: string | null
  adicionadoEm: string
  rodando: boolean
  /** Falso para jogos da conta da Steam que não estão neste computador. */
  instalado: boolean
  /** Endereço da capa, quando pode haver uma. */
  capa: string | null
  /** Endereço da arte larga, quando pode haver uma. */
  arte: string | null
  favorito: boolean
  /** Só para jogos da conta da Steam que têm conquistas. */
  conquistas: Conquistas | null
}

/** Formas de entrar no Kymera. A GOG não oferece login para aplicativos de fora. */
export const PROVEDORES = ['steam', 'google', 'epic', 'email'] as const
export type Provedor = (typeof PROVEDORES)[number]

export interface LoginNaTela {
  provedor: Provedor
  /** Nome ou e-mail que ajuda a reconhecer o login. */
  rotulo: string | null
}

export interface ContaNaTela {
  /** Falso enquanto não houver um servidor do Kymera. */
  disponivel: boolean
  /** Verdadeiro enquanto a pessoa entra pelo navegador. */
  entrando: boolean
  /** Formas de entrar que o servidor aceita agora. */
  provedores: Provedor[]
  /** Formas de entrar ligadas a esta conta. */
  logins: LoginNaTela[]
  /** Verdadeiro até a pessoa escolher um nome, em uma conta que não tem o da Steam. */
  semNome: boolean
  /** Nome no Kymera, ou `null` se ninguém entrou. */
  nome: string | null
  temAvatar: boolean
  /** A conta não deixa os detalhes de jogos públicos, então eles não aparecem. */
  jogosPrivados: boolean
}

/** Como a pessoa aparece para os amigos. */
export const MODOS = ['visivel', 'sem-jogo', 'invisivel'] as const
export type Modo = (typeof MODOS)[number]

export interface PessoaNaTela {
  id: string
  nome: string
  /** Endereço da foto, quando há uma. */
  avatar: string | null
}

export interface AmigoNaTela extends PessoaNaTela {
  estado: 'online' | 'ausente' | 'offline'
  jogo: { nome: string; capa: string | null; noCelular?: boolean } | null
}

export interface AmigosNaTela {
  situacao: 'carregando' | 'pronta' | 'sem-conexao'
  modo: Modo
  /** Código que a pessoa passa para receber pedidos. Vazio até o servidor responder. */
  codigo: string
  amigos: AmigoNaTela[]
  /** Pedidos que esperam a resposta da pessoa. */
  recebidos: PessoaNaTela[]
  /** Pedidos que a pessoa fez. */
  enviados: PessoaNaTela[]
}

export interface MensagemNaTela {
  id: number
  /** Verdadeiro nas que a própria pessoa enviou. */
  minha: boolean
  texto: string
  /** Data em ISO 8601. */
  em: string
}

/** Conversa com um amigo, para a lista. */
export interface ConversaNaTela {
  /** Id do amigo. */
  amigo: string
  nome: string
  /** Mensagens que a pessoa ainda não leu, até 100. */
  novas: number
  ultima: MensagemNaTela
}

export const LETRAS_POR_MENSAGEM = 2000
/** Quantas mensagens o servidor entrega de uma vez. */
export const MENSAGENS_POR_VEZ = 50

export interface ExecutavelEscolhido {
  caminho: string
  nomeSugerido: string
}

export interface AtualizacaoNaTela {
  /** `indisponivel` quando esta cópia não se atualiza sozinha. */
  estado:
    | 'indisponivel'
    | 'parada'
    | 'procurando'
    | 'em-dia'
    | 'disponivel'
    | 'baixando'
    | 'pronta'
    | 'instalando'
  /** Versão nova, se houver. */
  versao: string | null
  novidades: string[]
  /** De 0 a 100. */
  progresso: number
  pedeSenha: boolean
}

export interface NovidadesNaTela {
  versao: string
  itens: string[]
  /** Verdadeiro até a pessoa ver as novidades desta versão. */
  mostrar: boolean
}

export type Resultado = { ok: true } | { ok: false; erro: string }
/** `juntar` diz que o login é de outra conta da mesma pessoa, e que dá para juntar as duas. */
export type ResultadoLogin = { ok: true } | { ok: false; erro: string; juntar?: boolean }
export type ResultadoConquistas =
  | { ok: true; conquistas: ConquistaNaTela[] }
  | { ok: false; erro: string }

export type ResultadoEnvio = { ok: true; id: number } | { ok: false; erro: string }
export type ResultadoMensagens = { ok: true; mensagens: MensagemNaTela[] } | { ok: false; erro: string }

/** Tudo o que a interface pode pedir ao processo principal. */
export interface ApiKymera {
  infoApp(): Promise<InfoApp>
  alternarTelaCheia(): Promise<void>
  listarJogos(): Promise<JogoNaTela[]>
  escolherExecutavel(): Promise<ExecutavelEscolhido | null>
  adicionarJogo(nome: string, executavel: string): Promise<Resultado>
  renomearJogo(id: string, nome: string): Promise<Resultado>
  removerJogo(id: string): Promise<Resultado>
  favoritarJogo(id: string, favorito: boolean): Promise<Resultado>
  /** Abre o jogo. Se ele não estiver instalado, abre a instalação na Steam. */
  abrirJogo(id: string): Promise<Resultado>
  /** Traz os jogos da Steam, da Epic e da GOG, e passa a acompanhá-los. */
  importarJogos(): Promise<Resultado>
  /** Avisa quando a biblioteca muda. Devolve a função que cancela o aviso. */
  aoMudarJogos(avisar: (jogos: JogoNaTela[]) => void): () => void
  /** Cada conquista de um jogo da conta da Steam. */
  verConquistas(id: string): Promise<ResultadoConquistas>
  /** Todas as conquistas feitas. Elas chegam aos poucos depois do login. */
  verColecao(): Promise<ConquistaFeita[]>
  aoMudarColecao(avisar: (colecao: ConquistaFeita[]) => void): () => void
  /** `null` se a loja não tiver o jogo ou não responder, e para quem não entrou com a Steam. */
  verSobre(id: string): Promise<SobreOJogo | null>
  verConta(): Promise<ContaNaTela>
  /**
   * Abre o navegador. Termina quando a pessoa entra, cancela ou demora demais. Quem já está em uma
   * conta liga mais um login a ela.
   */
  entrar(provedor: Exclude<Provedor, 'email'>): Promise<ResultadoLogin>
  /** Envia um código de 6 números. */
  pedirCodigoEmail(email: string): Promise<Resultado>
  /** Entra, ou liga o e-mail à conta, com o código recebido. */
  entrarComEmail(numero: string): Promise<ResultadoLogin>
  /** Junta à conta atual a outra conta do último login recusado. */
  juntarContas(): Promise<ResultadoLogin>
  desligarLogin(provedor: Provedor): Promise<Resultado>
  escolherNome(nome: string): Promise<Resultado>
  cancelarEntrada(): Promise<void>
  sair(): Promise<void>
  aoMudarConta(avisar: (conta: ContaNaTela) => void): () => void
  verAmigos(): Promise<AmigosNaTela>
  aoMudarAmigos(avisar: (amigos: AmigosNaTela) => void): () => void
  adicionarAmigo(codigo: string): Promise<Resultado>
  aceitarAmigo(id: string): Promise<Resultado>
  /** Recusa ou cancela um pedido, ou desfaz a amizade. */
  desfazerAmigo(id: string): Promise<Resultado>
  copiarCodigo(): Promise<void>
  /** O código antigo deixa de valer. */
  trocarCodigo(): Promise<Resultado>
  mudarModo(modo: Modo): Promise<Resultado>
  /** Apaga do servidor a conta, com os logins e os amigos, e sai dela. */
  apagarDadosDeAmigos(): Promise<Resultado>
  /** Da mais recente para a mais antiga. Só entram os amigos com quem já há mensagens. */
  verConversas(): Promise<ConversaNaTela[]>
  /** Avisa também quando muda só o conteúdo de uma conversa. */
  aoMudarConversas(avisar: (conversas: ConversaNaTela[]) => void): () => void
  /** Mensagens em ordem, até 50. Com `antes`, as anteriores a essa mensagem. */
  lerConversa(amigo: string, antes?: number): Promise<ResultadoMensagens>
  /** A chave é um UUID. Repetir o envio com a mesma chave não duplica a mensagem. */
  enviarMensagem(amigo: string, texto: string, chave: string): Promise<ResultadoEnvio>
  marcarLida(amigo: string, ate: number): Promise<Resultado>
  /** Apaga para os dois. */
  apagarMensagem(id: number): Promise<Resultado>
  /** Só no computador: a pessoa clicou no aviso de uma mensagem. */
  aoAbrirConversa(avisar: (amigo: string) => void): () => void
  verAtualizacao(): Promise<AtualizacaoNaTela>
  procurarAtualizacao(): Promise<Resultado>
  baixarAtualizacao(): Promise<Resultado>
  /** Fecha o Kymera e abre a versão nova. */
  instalarAtualizacao(): Promise<Resultado>
  aoMudarAtualizacao(avisar: (atualizacao: AtualizacaoNaTela) => void): () => void
  /** Novidades da versão que está aberta. */
  verNovidades(): Promise<NovidadesNaTela>
  novidadesVistas(): Promise<void>
}

export const CANAIS = {
  infoApp: 'app:info',
  telaCheia: 'app:tela-cheia',
  listarJogos: 'jogos:listar',
  escolherExecutavel: 'jogos:escolher-executavel',
  adicionarJogo: 'jogos:adicionar',
  renomearJogo: 'jogos:renomear',
  removerJogo: 'jogos:remover',
  favoritarJogo: 'jogos:favoritar',
  abrirJogo: 'jogos:abrir',
  importarJogos: 'jogos:importar',
  jogosMudaram: 'jogos:mudaram',
  verConquistas: 'conta:conquistas',
  verSobre: 'jogos:sobre',
  verColecao: 'colecao:ver',
  colecaoMudou: 'colecao:mudou',
  verConta: 'conta:ver',
  entrar: 'conta:entrar',
  pedirCodigoEmail: 'conta:pedir-codigo-email',
  entrarComEmail: 'conta:entrar-com-email',
  juntarContas: 'conta:juntar',
  desligarLogin: 'conta:desligar-login',
  escolherNome: 'conta:escolher-nome',
  cancelarEntrada: 'conta:cancelar',
  sair: 'conta:sair',
  contaMudou: 'conta:mudou',
  verAmigos: 'amigos:ver',
  amigosMudaram: 'amigos:mudaram',
  adicionarAmigo: 'amigos:adicionar',
  aceitarAmigo: 'amigos:aceitar',
  desfazerAmigo: 'amigos:desfazer',
  copiarCodigo: 'amigos:copiar-codigo',
  trocarCodigo: 'amigos:trocar-codigo',
  mudarModo: 'amigos:mudar-modo',
  apagarDadosDeAmigos: 'amigos:apagar',
  verConversas: 'conversas:ver',
  conversasMudaram: 'conversas:mudaram',
  lerConversa: 'conversas:ler',
  enviarMensagem: 'conversas:enviar',
  marcarLida: 'conversas:lida',
  apagarMensagem: 'conversas:apagar',
  abrirConversa: 'conversas:abrir',
  verAtualizacao: 'atualizacao:ver',
  procurarAtualizacao: 'atualizacao:procurar',
  baixarAtualizacao: 'atualizacao:baixar',
  instalarAtualizacao: 'atualizacao:instalar',
  atualizacaoMudou: 'atualizacao:mudou',
  verNovidades: 'novidades:ver',
  novidadesVistas: 'novidades:vistas'
} as const

/** Protocolo interno que entrega imagens à interface, que não acessa a internet. */
export const PROTOCOLO_CAPA = 'capa'
export const ENDERECO_AVATAR = `${PROTOCOLO_CAPA}://conta/avatar`
