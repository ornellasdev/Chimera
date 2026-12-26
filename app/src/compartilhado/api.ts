import type { Idioma } from './idioma'
import type { Musica } from './musica'
import type { ApiDoOverlay, JanelaDoOverlay, OverlayNaTela, PedidoAoKymera, SinalDoVideo, VezDoOverlay } from './overlay'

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

/** Jogos adicionados pela pessoa que não são programas comuns do PC. */
/** `recomp` só existe em bibliotecas de antes da 0.33.1, e vale o mesmo que não ter tipo. */
export type TipoDeJogo = 'emulador' | 'recomp'

/** Jogo adicionado pelo arquivo que o abre. */
export interface Jogo {
  id: string
  nome: string
  /** O arquivo que abre o jogo ou, com um emulador, a ROM. */
  executavel: string
  /** Falta nos jogos comuns do PC. */
  tipo?: TipoDeJogo
  /** Programa que abre a ROM. */
  emulador?: string
  /** Só no RetroArch: o núcleo que imita o console. */
  nucleo?: string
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
  /** Falta nas da Steam. As do Kymera valem para os jogos de fora dela, e as do RetroAchievements, para os de emulador. */
  fonte?: 'kymera' | 'retro'
  /** Quanto falta para fazer, quando dá para medir. */
  falta?: string
}

/** Uma conquista como a Steam a publica. */
export interface ConquistaPublicada {
  nome: string
  descricao: string | null
  icone: string | null
  raridade: number | null
}

/** As conquistas que um jogo de fora da Steam tem nela. */
export interface ListaDaSteam {
  /** O Kymera sabe ler no save deste jogo o que a pessoa já fez. */
  automatica: boolean
  conquistas: (ConquistaPublicada & { feita: boolean; feitaEm: string | null })[]
  /** Quantas a Steam esconde até a pessoa fazer. Os nomes delas estragariam a surpresa. */
  secretas: number
}

/** Conquista que a pessoa já fez, de qualquer jogo. */
export interface ConquistaFeita {
  /** Id do jogo na biblioteca ou, com `deFora`, `PREFIXO_RETRO` e o número dele no site. */
  jogo: string
  /** Só nos jogos do RetroAchievements que não estão na biblioteca. */
  deFora?: { nome: string; capa: string | null }
  nome: string
  descricao: string | null
  icone: string | null
  feitaEm: string | null
  raridade: number | null
  /** Falta nas da Steam. */
  fonte?: 'kymera' | 'retro'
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
  origem: 'manual' | 'emulador' | 'steam' | 'epic' | 'gog' | 'battlenet'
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
  /** As da Steam, nos jogos dela que têm conquistas; as do RetroAchievements, nos de emulador que estão na lista dele; e as do Kymera, nos outros. */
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

/** Do menor para o maior. */
export const PLANOS = ['lite', 'plus', 'pro'] as const
export type Plano = (typeof PLANOS)[number]

/** Os selos que a administração dá a uma conta. */
export const VERIFICACOES = ['criador', 'personalidade', 'parceiro', 'staff'] as const
/** O que o selo ao lado do nome confirma. O de identidade só aparece em quem não tem outro, e não é a administração que dá. */
export type Verificacao = (typeof VERIFICACOES)[number] | 'identidade'

/** Os selos que a administração dá a um servidor. */
export const SELOS_DE_SERVIDOR = ['comunidade', 'oficial'] as const
export type SeloDeServidor = (typeof SELOS_DE_SERVIDOR)[number]

export interface AssinaturaNaTela {
  plano: Plano
  /** Data em ISO 8601, ou `null` se não vence. */
  ate: string | null
}

export interface ContaNaTela {
  /** Separa o que cada conta deixa guardado neste aparelho. */
  id: string | null
  /** Falso enquanto não houver um servidor do Kymera. */
  disponivel: boolean
  /** Verdadeiro enquanto a pessoa entra pelo navegador. */
  entrando: boolean
  /** O login deu certo, e o perfil e os jogos estão chegando. */
  abrindo: boolean
  /** Formas de entrar que o servidor aceita agora. */
  provedores: Provedor[]
  /** Página que confere se há uma pessoa, antes do código por e-mail. `null` se o servidor não pede. */
  humano: string | null
  /** Formas de entrar ligadas a esta conta. */
  logins: LoginNaTela[]
  /** Verdadeiro até a pessoa escolher um nome, em uma conta que não tem o da Steam. */
  semNome: boolean
  /** Nome no Kymera, ou `null` se ninguém entrou. */
  nome: string | null
  /** Endereço da foto, quando há uma. */
  avatar: string | null
  /** A foto foi enviada pela pessoa, e não veio da Steam. */
  fotoEscolhida: boolean
  /** Pode ter mais de uma linha. Vazia se a pessoa não escreveu nada. */
  descricao: string
  /** Id do jogo da arte do perfil, ou `null` para o mais jogado. */
  fundo: string | null
  /** Administra a plataforma. Só decide o que aparece: quem confere a permissão é o servidor. */
  administra: boolean
  assinatura: AssinaturaNaTela | null
  verificacao: Verificacao | null
  /** A conta não deixa os detalhes de jogos públicos, então eles não aparecem. */
  jogosPrivados: boolean
  /** Falso até as conquistas de todos os jogos serem contadas pela primeira vez. Antes, o nível seria menor. */
  nivelPronto: boolean
}

/** Conquistas que estão chegando da Steam. Primeiro a contagem de cada jogo, depois os detalhes. */
export interface Carregamento {
  etapa: 'contagem' | 'detalhes'
  /** Jogos já consultados. */
  feitos: number
  total: number
}

export const LETRAS_NA_DESCRICAO = 190

/** O que faltar continua como está. */
export interface MudancasDoPerfil {
  nome?: string
  descricao?: string
  fundo?: string | null
  /** JPEG em base64. `null` tira a foto enviada e volta à da Steam, se houver. */
  foto?: string | null
}

/** Como a pessoa aparece para os amigos. */
export const MODOS = ['visivel', 'sem-jogo', 'invisivel'] as const
export type Modo = (typeof MODOS)[number]

export interface PessoaNaTela {
  id: string
  nome: string
  /** Endereço da foto, quando há uma. */
  avatar: string | null
  /** Falta nos servidores mais antigos. */
  verificacao?: Verificacao | null
}

/** O que alguém faz agora, para quem pode ver. */
export interface SituacaoNaTela {
  estado: 'online' | 'ausente' | 'offline'
  jogo: { nome: string; capa: string | null; noCelular?: boolean } | null
}

export interface AmigoNaTela extends PessoaNaTela, SituacaoNaTela {
  descricao: string
  /** O que a pessoa escuta no Spotify, se ela quis mostrar. */
  musica: Musica | null
}

export interface AmigosNaTela {
  situacao: 'carregando' | 'pronta' | 'sem-conexao'
  modo: Modo
  /** A música da própria pessoa. Só existe depois que ela liga a opção. */
  musica: {
    mostrar: boolean
    tocando: Musica | null
    /** A pessoa está invisível, então os amigos não veem. */
    escondida: boolean
    /** Só no celular: o Spotify ainda não contou nada ao Kymera. */
    semSinal?: boolean
  }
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
  /** Só nos canais dos servidores. Com um amigo, quem não é a pessoa é ele. */
  autor?: PessoaNaTela
  /** Falta nos servidores mais antigos. */
  reacoes?: ReacaoNaTela[]
  /** Só nos canais dos servidores. */
  fixada?: boolean
  /** De alguém que a pessoa bloqueou. A tela só mostra se ela pedir. */
  bloqueada?: boolean
  imagens?: ImagemNaTela[]
  gif?: GifNaTela
}

/** Os endereços abrem a imagem por alguns dias, sem a sessão. São nulos quando o servidor não os consegue agora. */
export interface ImagemNaTela {
  id: string
  /** Da imagem inteira, em pixels. */
  largura: number
  altura: number
  endereco: string | null
  /** Uma cópia menor, para a conversa. */
  previa: string | null
}

export interface GifNaTela {
  id: string
  endereco: string
  largura: number
  altura: number
  descricao: string
}

/** GIF que a busca achou. */
export interface GifAchado extends GifNaTela {
  previa: Pick<GifNaTela, 'endereco' | 'largura' | 'altura'>
}

/** O que a pessoa envia. Precisa de texto, de uma imagem guardada antes ou de um GIF. */
export interface MensagemNova {
  texto: string
  /** Ids que `guardarImagem` devolveu, na ordem em que aparecem. */
  imagens?: string[]
  gif?: GifNaTela
}

/** WebP ou GIF em base64. */
export interface ImagemNova {
  imagem: string
  previa: string | null
}

/** O que o servidor deixa enviar além do texto. */
export interface AnexosNaTela {
  imagens: boolean
  gifs: boolean
}

export interface ReacaoNaTela {
  emoji: string
  quantas: number
  /** A própria pessoa reagiu com ela. */
  minha: boolean
  /** Os primeiros a reagir. */
  nomes: string[]
}

/** Conversa com um amigo, para a lista. */
export interface ConversaNaTela {
  /** Id do amigo. */
  amigo: string
  nome: string
  /** Mensagens que a pessoa ainda não leu, até 100. */
  novas: number
  /** O que ela leva além do texto vai só em `anexo`. */
  ultima: Omit<MensagemNaTela, 'imagens' | 'gif'> & { anexo?: 'imagem' | 'gif' }
}

export const SIMBOLOS = ['gato', 'cachorro', 'passaro', 'peixe', 'coelho', 'fantasma', 'caveira', 'montanha', 'chama', 'raio', 'espada', 'controle'] as const
export type Simbolo = (typeof SIMBOLOS)[number]
export const CORES = ['roxo', 'laranja', 'azul', 'cinza', 'vermelho', 'verde'] as const
export type Cor = (typeof CORES)[number]

/** Como o servidor aparece. */
export interface CaraDoServidor {
  nome: string
  simbolo: Simbolo
  cor: Cor
}

/** O servidor de um convite, para a pessoa ver antes de aceitar. */
export interface ConviteNaTela extends CaraDoServidor {
  /** Id do servidor. */
  id: string
  /** Falta nos servidores mais antigos. */
  selo?: SeloDeServidor | null
  pessoas: number
  /** Data em ISO 8601, ou `null` se o convite não tem prazo. */
  venceEm: string | null
  /** A pessoa já está no servidor. */
  dentro: boolean
}

/** Convite com prazo. */
export interface LinkDeConvite {
  codigo: string
  venceEm: string
  /** Nome da única pessoa que pode usar o convite, ou `null` se vale para quem tiver o link. */
  para: string | null
}

/** Uma hora, um dia e uma semana. */
export const HORAS_DOS_LINKS = [1, 24, 168] as const
export type HorasDoLink = (typeof HORAS_DOS_LINKS)[number]

export type Papel = 'dono' | 'moderador' | 'membro'

export interface CanalNaTela {
  id: number
  tipo: 'texto' | 'voz'
  nome: string
  /** Mensagens que a pessoa ainda não leu, até 100. */
  novas: number
  /** A pessoa não quer saber das mensagens novas deste canal. */
  silenciado?: boolean
  /** Id da última mensagem, ou zero. */
  ultima: number
  /** Quem está na sala, nos canais de voz. */
  pessoas?: PessoaNaVoz[]
}

export interface ServidorNaTela extends CaraDoServidor {
  id: string
  /** Falta nos servidores mais antigos. */
  selo?: SeloDeServidor | null
  /** O que a própria pessoa é no servidor. */
  papel: Papel
  canais: CanalNaTela[]
  /** Muda quando as pessoas do servidor podem ter mudado, para a tela buscar de novo. */
  vez: number
}

/** A situação falta nos servidores mais antigos. */
export interface MembroNaTela extends PessoaNaTela, Partial<SituacaoNaTela> {
  papel: Papel
  /** Verdadeiro na linha da própria pessoa. */
  eu: boolean
  /** A pessoa a bloqueou. */
  bloqueada?: boolean
}

/** Por que alguém denuncia. */
export const MOTIVOS_DA_DENUNCIA = [
  'assedio',
  'odio',
  'menor',
  'intima',
  'crime',
  'sexual',
  'autoral',
  'golpe',
  'falsa',
  'idade',
  'outro'
] as const
export type MotivoDaDenuncia = (typeof MOTIVOS_DA_DENUNCIA)[number]
/** `conversa` e `canal` são mensagens. */
export type TipoDaDenuncia = 'conversa' | 'canal' | 'analise' | 'pessoa' | 'servidor'
/** `suspender` tem prazo, e `banir` não. */
export type DecisaoDaDenuncia = 'manter' | 'remover' | 'suspender' | 'banir'
export const LETRAS_NA_DENUNCIA = 1000

export interface DenunciaNova {
  tipo: TipoDaDenuncia
  /** O número da mensagem ou da análise, ou o id da pessoa ou do servidor. */
  alvo: string
  motivo: MotivoDaDenuncia
  /** Vazio quando a pessoa não quis contar mais. */
  texto: string
}

/** Uma denúncia que a pessoa fez, ou a decisão sobre algo que ela publicou. */
export interface DenunciaNaTela {
  id: string
  papel: 'denunciante' | 'autor'
  tipo: TipoDaDenuncia
  motivo: MotivoDaDenuncia
  /** Quando foi feita ou decidida, em ISO 8601. */
  quando: string
  emAnalise: boolean
  decisao: DecisaoDaDenuncia | null
  /** Por quantos dias a conta ficou suspensa. */
  dias: number | null
  /** O motivo que a administração escreveu. */
  explicacao: string | null
  /** A pessoa ainda não viu esta decisão. */
  nova: boolean
  podeContestar: boolean
  contestada: boolean
  /** O começo do texto denunciado. */
  trecho: string
  /** De quem é o conteúdo. Nulo para o próprio autor. */
  nome: string | null
}

/** Bloquear pessoas e denunciar conteúdo. O computador e o celular usam a mesma implementação. */
export interface ApiDaProtecao {
  bloqueadas(): Promise<ResultadoCom<{ pessoas: PessoaNaTela[] }>>
  /** Também desfaz a amizade. A outra pessoa não é avisada. */
  bloquear(pessoa: string): Promise<Resultado>
  desbloquear(pessoa: string): Promise<Resultado>
  denunciar(denuncia: DenunciaNova): Promise<Resultado>
  denuncias(): Promise<ResultadoCom<{ denuncias: DenunciaNaTela[] }>>
  marcarVistas(): Promise<Resultado>
  /** Pede outra análise, uma vez por decisão. */
  contestar(denuncia: string, texto: string): Promise<Resultado>
}

/** Partes do perfil que cada pessoa pode esconder dos amigos. */
export const PARTES_DO_PERFIL = ['nivel', 'horas', 'jogos', 'jogados', 'conquistas'] as const
export type ParteDoPerfil = (typeof PARTES_DO_PERFIL)[number]

/** O que os amigos veem dos jogos e das conquistas de alguém, somado no aparelho da pessoa. */
export interface ResumoDoPerfil {
  nivel: { numero: number; feito: number; meta: number }
  horas: number
  jogos: number
  conquistas: { feitas: number; platinas: number }
  /** Os mais jogados, do maior tempo para o menor. */
  jogados: { nome: string; appId: string | null; segundos: number }[]
  /** `icone` é o número do jogo e o arquivo na Steam, ou o caminho no RetroAchievements. */
  vitrine: { nome: string; jogo: string; icone: string | null; raridade: number | null }[]
}

/** O perfil de um amigo. Falta tudo o que ele esconde. */
export interface PerfilNaTela {
  capa: { capa: string | null; arte: string | null } | null
  /** `null` se o amigo ainda não usou uma versão que envia o resumo. */
  resumo: {
    /** Sem o progresso quando ele deixaria descobrir algo escondido. */
    nivel?: { numero: number; feito?: number; meta?: number }
    horas?: number
    jogos?: number
    conquistas?: { feitas: number; platinas: number }
    jogados?: { nome: string; capa: string | null; segundos?: number }[]
    vitrine?: { nome: string; jogo: string; icone: string | null; raridade: number | null }[]
  } | null
}

/** O perfil completo dos amigos e o que a pessoa mostra do dela. */
export interface ApiDosPerfis {
  ver(amigo: string): Promise<ResultadoCom<{ perfil: PerfilNaTela }>>
  publicar(resumo: ResumoDoPerfil): Promise<Resultado>
  verEscondidas(): Promise<ResultadoCom<{ escondidas: ParteDoPerfil[] }>>
  /** A lista inteira do que fica escondido. */
  esconder(escondidas: ParteDoPerfil[]): Promise<Resultado>
}

export const ACOES_DOS_PERFIS = ['ver', 'publicar', 'verEscondidas', 'esconder'] as const satisfies (keyof ApiDosPerfis)[]

export const ACOES_DA_PROTECAO = [
  'bloqueadas',
  'bloquear',
  'desbloquear',
  'denunciar',
  'denuncias',
  'marcarVistas',
  'contestar'
] as const satisfies (keyof ApiDaProtecao)[]

export const LETRAS_POR_NOME = 40
export const LETRAS_POR_MENSAGEM = 2000
/** Quantas mensagens o servidor entrega de uma vez. */
export const MENSAGENS_POR_VEZ = 50

export interface ExecutavelEscolhido {
  caminho: string
  nomeSugerido: string
}

export interface PastaDeJogo {
  pasta: string
  /** Programas que podem ser o jogo, do mais provável ao menos. */
  achados: ExecutavelEscolhido[]
}

export interface EmuladorNaTela {
  caminho: string
  nome: string
  /** O RetroArch só abre uma ROM com o núcleo do console dela. */
  pedeNucleo: boolean
}

/** Como o arquivo escolhido é aberto. Sem isto, é um jogo comum do PC. */
export type ComoAbrir = { tipo: 'emulador'; emulador: string; nucleo?: string }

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
  /** Falso para uma versão achada nas verificações de rotina, que não interrompem com uma janela. */
  avisar: boolean
}

export interface VersaoAnterior {
  versao: string
  itens: string[]
}

export interface NovidadesNaTela {
  versao: string
  itens: string[]
  /** Da mais nova para a mais antiga. */
  anteriores: VersaoAnterior[]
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

export type ResultadoCom<T> = ({ ok: true } & T) | { ok: false; erro: string }

/** Servidores com canais. O computador e o celular usam a mesma implementação. */
export interface ApiDosServidores {
  /** Na ordem em que a pessoa entrou. */
  ver(): Promise<ServidorNaTela[]>
  criar(cara: CaraDoServidor): Promise<ResultadoCom<{ id: string }>>
  mudar(servidor: string, cara: CaraDoServidor): Promise<Resultado>
  apagar(servidor: string): Promise<Resultado>
  sair(servidor: string): Promise<Resultado>
  /** Entra no servidor do convite. */
  aceitarConvite(convite: string): Promise<ResultadoCom<{ id: string }>>
  espiarConvite(convite: string): Promise<ResultadoCom<{ convite: ConviteNaTela }>>
  /** O convite sem prazo, ou `null` se não houver um, e os que têm prazo. */
  verConvite(servidor: string): Promise<ResultadoCom<{ convite: string | null; links: LinkDeConvite[] }>>
  /** Cria o convite sem prazo. O antigo deixa de valer. */
  criarConvite(servidor: string): Promise<ResultadoCom<{ convite: string | null; links: LinkDeConvite[] }>>
  cancelarConvite(servidor: string): Promise<Resultado>
  /** Cria um convite com prazo. Com `para`, só esse amigo pode usar. */
  criarLink(servidor: string, horas: HorasDoLink, para?: string): Promise<ResultadoCom<{ codigo: string }>>
  cancelarLink(servidor: string, codigo: string): Promise<Resultado>
  verMembros(servidor: string): Promise<ResultadoCom<{ membros: MembroNaTela[] }>>
  mudarPapel(servidor: string, pessoa: string, papel: Papel): Promise<Resultado>
  /** Quem é removido não volta com o convite antigo. */
  removerMembro(servidor: string, pessoa: string): Promise<Resultado>
  criarCanal(servidor: string, tipo: CanalNaTela['tipo'], nome: string): Promise<ResultadoCom<{ id: number }>>
  renomearCanal(canal: number, nome: string): Promise<Resultado>
  apagarCanal(canal: number): Promise<Resultado>
  lerCanal(canal: number, antes?: number): Promise<ResultadoMensagens>
  enviarNoCanal(canal: number, mensagem: MensagemNova, chave: string): Promise<ResultadoEnvio>
  marcarCanalLido(canal: number, ate: number): Promise<Resultado>
  apagarDoCanal(canal: number, mensagem: number): Promise<Resultado>
  /** Põe ou tira a própria reação. */
  reagirNoCanal(canal: number, mensagem: number, emoji: string, por: boolean): Promise<Resultado>
  /** O dono e os moderadores fixam uma mensagem para todos, ou a soltam. */
  fixarNoCanal(canal: number, mensagem: number, fixada: boolean): Promise<Resultado>
  /** Da que foi fixada por último para a primeira. */
  verFixadas(canal: number): Promise<ResultadoMensagens>
  /** As 50 mais novas com o texto, da mais nova para a mais antiga. */
  buscarNoCanal(canal: number, texto: string): Promise<ResultadoMensagens>
  /** Vale só para a própria pessoa. */
  silenciarCanal(canal: number, silenciado: boolean): Promise<Resultado>
}

export interface PessoaNaVoz extends PessoaNaTela {
  eu: boolean
  mudo: boolean
  surdo: boolean
  /** Está transmitindo a tela. */
  tela: boolean
  /** Está com a câmera ligada. Falta em quem usa um Kymera até a 0.24.0, que não mostra a câmera à parte. */
  camera?: boolean | null
  /** Muda a cada entrada na sala. */
  entrou: number
}

/** Um canal de voz ou a chamada com um amigo. */
export type Sala = { canal: number } | { amigo: string }

export interface EstadoDaVoz {
  /** Falso enquanto o servidor não tiver como fazer chamadas. */
  disponivel: boolean
  /** Chamadas de amigos em que alguém está, inclusive a própria pessoa. */
  chamadas: { amigo: string; pessoas: PessoaNaVoz[] }[]
}

export type AvisoDaVoz =
  | { tipo: 'sala'; sala: Sala; pessoas: PessoaNaVoz[]; quando: number }
  | { tipo: 'recusada' | 'recusei'; amigo: string }
  | ({ tipo: 'sinal' } & SinalRecebido)

/** A descrição da conexão de um aparelho, para o outro se ligar a ele. */
export interface Sinal {
  sinal: 'oferta' | 'resposta'
  /** Sorteada a cada tentativa. A resposta repete a da oferta. */
  vez: string
  sdp: string
}
export interface SinalRecebido extends Sinal {
  de: string
  /** A entrada de quem enviou e a de quem recebe. */
  entrou: number
  para: number
}

/** Servidor TURN, no formato que o WebRTC espera. */
export interface Rele {
  urls: string[]
  username: string
  credential: string
}

interface SalaAgora {
  pessoas: PessoaNaVoz[]
  quando: number
}
export interface Aparelhagem {
  mudo: boolean
  surdo: boolean
}
type FalhaDaVoz = { ok: false; erro: string; /** A chamada acabou, e insistir não adianta. */ acabou?: boolean }
export type ResultadoDaVoz<T = object> = ({ ok: true } & T) | FalhaDaVoz

/**
 * Combina com o servidor as conexões de uma chamada. O som não passa por aqui: vai da interface
 * direto para os outros aparelhos. O bilhete identifica a chamada aberta neste aparelho.
 */
export interface ApiDaVoz {
  ver(): Promise<EstadoDaVoz>
  /** Com `oculto`, o servidor recusa se não tiver como esconder o IP. */
  entrar(
    sala: Sala,
    como: Aparelhagem & { oculto: boolean; camera: boolean }
  ): Promise<ResultadoDaVoz<{ bilhete: string; rele: Rele | null } & SalaAgora>>
  /** Sinal de vida. Sem ele por dois minutos e meio, a pessoa sai da sala. */
  manter(bilhete: string, agora: Aparelhagem & { tela: boolean; camera: boolean }): Promise<ResultadoDaVoz<SalaAgora>>
  sair(bilhete: string): Promise<void>
  recusar(amigo: string): Promise<Resultado>
  /** Entrega a descrição da conexão a uma pessoa da sala, se a entrada dela ainda for a mesma. */
  sinalizar(bilhete: string, para: string, entrou: number, sinal: Sinal): Promise<Resultado>
}

export const ACOES_DA_VOZ = ['ver', 'entrar', 'manter', 'sair', 'recusar', 'sinalizar'] as const satisfies (keyof ApiDaVoz)[]

export interface FonteDeTela {
  id: string
  nome: string
  tipo: 'tela' | 'janela'
  imagem: string | null
}

/** A escolha do que transmitir. */
export interface ApiDaTela {
  /** Nulo quando é o sistema que pergunta o que transmitir. */
  fontes(): Promise<FonteDeTela[] | null>
  /** Libera uma captura, da fonte escolhida ou da que o sistema perguntar. */
  escolher(fonte: string | null, som: boolean): Promise<void>
  /** Só no Linux: devolve o nome do microfone que carrega o som do computador. */
  ligarSom(): Promise<string | null>
  desligarSom(): Promise<void>
}

export const ACOES_DA_TELA = ['fontes', 'escolher', 'ligarSom', 'desligarSom'] as const satisfies (keyof ApiDaTela)[]

export interface ApiDosAnexos {
  ver(): Promise<AnexosNaTela>
  /** A imagem espera a mensagem por uma hora. */
  guardarImagem(imagem: ImagemNova): Promise<ResultadoCom<{ id: string }>>
  /** Os GIFs do KLIPY. Sem busca, os do momento. A primeira página é a 1. */
  buscarGifs(busca: string, pagina: number): Promise<ResultadoCom<{ gifs: GifAchado[]; temMais: boolean }>>
}

export const ACOES_DOS_ANEXOS = ['ver', 'guardarImagem', 'buscarGifs'] as const satisfies (keyof ApiDosAnexos)[]

/** O que a interface pode chamar em `ApiDosServidores`. */
export const ACOES_DOS_SERVIDORES = [
  'ver',
  'criar',
  'mudar',
  'apagar',
  'sair',
  'aceitarConvite',
  'espiarConvite',
  'verConvite',
  'criarConvite',
  'cancelarConvite',
  'criarLink',
  'cancelarLink',
  'verMembros',
  'mudarPapel',
  'removerMembro',
  'criarCanal',
  'renomearCanal',
  'apagarCanal',
  'lerCanal',
  'enviarNoCanal',
  'marcarCanalLido',
  'apagarDoCanal',
  'reagirNoCanal',
  'fixarNoCanal',
  'verFixadas',
  'buscarNoCanal',
  'silenciarCanal'
] as const satisfies (keyof ApiDosServidores)[]

export interface ResumoDaPlataforma {
  pessoas: number
  servidores: number
  assinantes: number
  suspensas: number
  /** Contas e servidores com selo, mesmo parado. */
  verificadas: number
  /** À espera de uma decisão. */
  denuncias: number
}

/** O que foi denunciado e nada além disso. */
export interface CopiaDenunciada {
  /** O nome de quem publicou, naquele dia. */
  nome: string
  texto?: string
  gif?: GifNaTela | null
  /** Quantas imagens a mensagem levava. */
  imagens?: number
  em?: string
  canal?: string
  servidor?: string
  simbolo?: string
  cor?: string
  /** O número do jogo na Steam. */
  jogo?: string
  recomenda?: boolean
}

export interface DenunciaAdministrada {
  id: string
  tipo: TipoDaDenuncia
  motivo: MotivoDaDenuncia
  /** O que quem denunciou escreveu. */
  texto: string
  criadaEm: string
  aberta: boolean
  copia: CopiaDenunciada
  /** Nulos quando a conta foi apagada. */
  de: PessoaNaTela | null
  acusada: (PessoaNaTela & { suspensa: boolean; suspensaAte: string | null }) | null
  decisao: DecisaoDaDenuncia | null
  dias: number | null
  explicacao: string | null
  laudo: string | null
  decididaEm: string | null
  contestacao: string | null
  contestadaPor: 'denunciante' | 'autor' | null
  /** Outras denúncias da mesma coisa. */
  mesmoAlvo: number
  /** Outras vezes em que algo desta pessoa foi removido. */
  jaPunida: number
}

export interface DenunciaInteira extends DenunciaAdministrada {
  /** A foto enviada, como `data:`, quando a denúncia é de um perfil. */
  foto: string | null
  /** O endereço abre por uma hora, e é nulo se a imagem não existe mais. */
  imagens: { id: string; largura: number; altura: number; endereco: string | null }[]
}

export interface NovaDecisao {
  decisao: DecisaoDaDenuncia
  /** Quem denunciou e quem publicou leem este texto. */
  explicacao: string
  /** Só em uma suspensão. */
  dias?: number
  /** Banir por um crime exige o laudo da investigação. */
  crime?: boolean
  laudo?: string
}

export interface PessoaAdministrada extends PessoaNaTela {
  /** Código de amigo. */
  codigo: string
  /** Data em ISO 8601. */
  criadaEm: string
  administra: boolean
  suspensa: boolean
  /** Nulo em uma suspensão sem prazo. */
  suspensaAte?: string | null
  assinatura: AssinaturaNaTela | null
  /** O selo que parou de aparecer porque a conta mudou de nome, e o nome confirmado antes. */
  seloPausado: { verificacao: Verificacao; nome: string } | null
  logins: Provedor[]
}

export interface ServidorAdministrado extends CaraDoServidor {
  id: string
  criadoEm: string
  selo: SeloDeServidor | null
  /** O selo que parou de aparecer porque o servidor mudou de nome, e o nome confirmado antes. */
  seloPausado: { selo: SeloDeServidor; nome: string } | null
  /** Nome do dono. */
  dono: string
  pessoas: number
}

export type MembroAdministrado = PessoaNaTela & { papel: Papel }

/** O servidor recusa todas para quem não administra a plataforma. As listas trazem até 50, e o total. */
export interface ApiDaAdministracao {
  resumo(): Promise<ResultadoCom<ResumoDaPlataforma>>
  pessoas(busca: string, comSelo: boolean): Promise<ResultadoCom<{ total: number; pessoas: PessoaAdministrada[] }>>
  /** Sem plano, tira a assinatura. Sem dias, ela não vence. */
  assinar(pessoa: string, plano: Plano | null, dias: number | null): Promise<Resultado>
  /** Sem verificação, tira o selo. O nome é o que está na tela: se mudou, o servidor recusa. */
  verificar(pessoa: string, nome: string, verificacao: Verificacao | null): Promise<Resultado>
  /** Sem prazo, até reativar. A pessoa lê o motivo ao tentar entrar. */
  suspender(pessoa: string, suspensa: boolean, motivo?: string): Promise<Resultado>
  apagarPessoa(pessoa: string): Promise<Resultado>
  servidores(busca: string, comSelo: boolean): Promise<ResultadoCom<{ total: number; servidores: ServidorAdministrado[] }>>
  membros(servidor: string): Promise<ResultadoCom<{ membros: MembroAdministrado[] }>>
  /** Como `verificar`, para um servidor. */
  selarServidor(servidor: string, nome: string, selo: SeloDeServidor | null): Promise<Resultado>
  /** O dono antigo vira moderador. */
  trocarDono(servidor: string, pessoa: string): Promise<Resultado>
  removerMembro(servidor: string, pessoa: string): Promise<Resultado>
  apagarServidor(servidor: string): Promise<Resultado>
  denuncias(decididas: boolean): Promise<ResultadoCom<{ total: number; denuncias: DenunciaAdministrada[] }>>
  denuncia(id: string): Promise<ResultadoCom<{ denuncia: DenunciaInteira }>>
  decidir(id: string, decisao: NovaDecisao): Promise<Resultado>
}

export const ACOES_DA_ADMINISTRACAO = [
  'resumo',
  'pessoas',
  'assinar',
  'verificar',
  'suspender',
  'apagarPessoa',
  'servidores',
  'membros',
  'selarServidor',
  'trocarDono',
  'removerMembro',
  'apagarServidor',
  'denuncias',
  'denuncia',
  'decidir'
] as const satisfies (keyof ApiDaAdministracao)[]

/** Um jogo com as imagens da loja, quando ele tem um número na Steam. */
export interface JogoDaPartida {
  nome: string
  appId: string | null
  capa: string | null
  arte: string | null
}

export interface PartidaNaTela {
  codigo: string
  nome: string
  jogo: JogoDaPartida
  /** Data em ISO 8601. */
  quando: string
  vagas: number
  /** Quem vai recebe um aviso 10 minutos antes. */
  lembrar: boolean
  /** Id do servidor em que ela foi publicada, ou `null` se foi só para os convidados. */
  servidor: string | null
  /** A própria pessoa criou. */
  minha: boolean
  /** Nome de quem criou. */
  dono: string
  /** A própria pessoa vai. */
  vai: boolean
  voz: { canal: number; nome: string } | null
  /** Quem vai, na ordem em que respondeu. */
  pessoas: PessoaNaTela[]
}

export const VAGAS = { minimo: 2, maximo: 20 } as const
export const LETRAS_DA_PARTIDA = 60

export interface NovaPartida {
  nome: string
  jogo: { nome: string; appId: string | null }
  quando: string
  vagas: number
  /** Canal de texto que recebe o convite, ou `null` para mandar só aos convidados. */
  canal: number | null
  voz: number | null
  lembrar: boolean
  /** Ids de amigos. Cada um recebe o convite na conversa. */
  convidados: string[]
}

/** Quem pode ver os jogos que tem em comum com a pessoa. */
export type QuemVeOsJogos = 'amigos' | 'servidores'

export interface PartilhaNaTela {
  /** `null` para quem não compartilha, que é como todos começam. */
  com: QuemVeOsJogos | null
  /** Os jogos deste aparelho. */
  jogos: { nome: string; oculto: boolean }[]
}

/** Partidas marcadas e jogos em comum. O computador e o celular usam a mesma implementação. */
export interface ApiDasPartidas {
  /** As que ainda vão acontecer e as que começaram há pouco: as da pessoa, os convites e as dos servidores dela. */
  listar(): Promise<PartidaNaTela[]>
  ver(codigo: string): Promise<ResultadoCom<{ partida: PartidaNaTela }>>
  criar(partida: NovaPartida): Promise<ResultadoCom<{ codigo: string }>>
  /** Diz que vai ou desiste. */
  responder(codigo: string, vai: boolean): Promise<ResultadoCom<{ partida: PartidaNaTela }>>
  /** Só quem criou. */
  cancelar(codigo: string): Promise<Resultado>
  verPartilha(): Promise<ResultadoCom<{ partilha: PartilhaNaTela }>>
  /** Com `null`, para de compartilhar e apaga a lista do servidor. */
  compartilhar(com: QuemVeOsJogos | null, ocultos: string[]): Promise<Resultado>
  /** `faltam` são as pessoas que não compartilham com quem pede, e ficam de fora da conta. */
  emComum(pessoas: string[]): Promise<ResultadoCom<{ faltam: string[]; jogos: JogoDaPartida[] }>>
}

export const ACOES_DAS_PARTIDAS = [
  'listar',
  'ver',
  'criar',
  'responder',
  'cancelar',
  'verPartilha',
  'compartilhar',
  'emComum'
] as const satisfies (keyof ApiDasPartidas)[]

/** Um backup guardado no Google Drive da pessoa. Nunca é sobrescrito: cada mudança vira uma cópia nova. */
export interface CopiaNaTela {
  id: string
  /** Quando foi guardada, em ISO 8601. */
  quando: string
  computador: string
  esteComputador: boolean
  /** Soma dos arquivos, em bytes. */
  tamanho: number
  arquivos: number
  /** `antes` é a cópia automática do save que uma restauração trocou. */
  tipo: 'automatica' | 'manual' | 'antes'
  /** Nenhuma outra cópia a substituiu. */
  atual: boolean
  /** O jogo deste computador guarda os saves nos mesmos lugares. */
  serve: boolean
}

/**
 * - `sem-save`: nenhum arquivo foi encontrado, nem aqui nem na nuvem.
 * - `sem-copia`: há save aqui e nada na nuvem.
 * - `mudou`: o save daqui mudou depois da última cópia.
 * - `nova`: a nuvem tem um save mais novo, e o daqui já está guardado.
 * - `escolher`: o jogo andou em dois computadores, e só a pessoa sabe qual vale.
 * - `na-nuvem`: há cópias, mas nenhum save aqui.
 */
export type SituacaoDoSave = 'sem-save' | 'sem-copia' | 'em-dia' | 'mudou' | 'nova' | 'escolher' | 'na-nuvem'

export interface SaveNaTela {
  /** Identifica o jogo em todos os computadores. */
  chave: string
  nome: string
  /** Id na biblioteca, ou `null` se o jogo não estiver neste computador. */
  jogo: string | null
  situacao: SituacaoDoSave
  /** O save deste computador. */
  local: { tamanho: number; arquivos: number; mudouEm: string } | null
  /** Da mais nova para a mais antiga. */
  copias: CopiaNaTela[]
  fazendo: 'guardando' | 'restaurando' | null
  erro: string | null
  /** Parte do save fica no registro do Windows, que o Kymera não copia. */
  noRegistro: boolean
  /** Pasta que a pessoa escolheu, no lugar da que o Kymera conhece. */
  pasta: string | null
  /** O jogo já foi jogado, e falta a pessoa dizer onde o save dele fica. */
  faltaPasta?: boolean
  /** Pastas em que o jogo gravou durante a partida, para a pessoa dizer qual é a do save. */
  sugestoes?: string[]
}

export interface SavesNaTela {
  drive: 'carregando' | 'indisponivel' | 'desligado' | 'ligando' | 'ligado'
  /** Conta do Google em que os saves ficam. */
  email: string | null
  /** Bytes livres no Drive, ou `null` se ele não tiver limite ou ainda não tiver respondido. */
  livre: number | null
  /** Guarda sozinho quando um jogo fecha. */
  automatico: boolean
  atualizando: boolean
  erro: string | null
  jogos: SaveNaTela[]
}

export interface ApiDosSaves {
  ver(): Promise<SavesNaTela>
  /** Abre o navegador para a pessoa dar a permissão. */
  ligar(): Promise<Resultado>
  cancelar(): Promise<void>
  /** Esquece a permissão neste aparelho. As cópias continuam no Drive. */
  desligar(): Promise<void>
  mudarAutomatico(ligado: boolean): Promise<void>
  /** Olha de novo os saves daqui e as cópias da nuvem. */
  atualizar(): Promise<Resultado>
  guardar(chave: string): Promise<Resultado>
  /** Guarda todos os que mudaram. Os que esperam uma escolha ficam de fora. */
  guardarTudo(): Promise<Resultado>
  /** Guarda o save daqui, se ele ainda não estiver na nuvem, e só então põe a cópia no lugar. */
  restaurar(chave: string, copia: string): Promise<Resultado>
  /** Fica com o save deste computador. O da nuvem continua no histórico. */
  manter(chave: string): Promise<Resultado>
  /** Manda uma cópia para a lixeira do Drive. */
  apagar(copia: string): Promise<Resultado>
  /** Abre a janela do sistema. */
  escolherPasta(chave: string): Promise<Resultado>
  /** Só aceita uma das pastas de `sugestoes`. */
  usarSugestao(chave: string, pasta: string): Promise<Resultado>
  /** A pessoa diz que nenhuma das sugestões é a do save. */
  recusarSugestoes(chave: string): Promise<Resultado>
  esquecerPasta(chave: string): Promise<Resultado>
}

export const ACOES_DOS_SAVES = [
  'ver',
  'ligar',
  'cancelar',
  'desligar',
  'mudarAutomatico',
  'atualizar',
  'guardar',
  'guardarTudo',
  'restaurar',
  'manter',
  'apagar',
  'escolherPasta',
  'usarSugestao',
  'recusarSugestoes',
  'esquecerPasta'
] as const satisfies (keyof ApiDosSaves)[]

export interface PrecoNaTela {
  centavos: number
  /** Sem o desconto. */
  cheio: number
  /** De 0 a 100. */
  desconto: number
}

/** Uma das formas de comprar o jogo na Steam, em reais. */
export interface EdicaoNaTela {
  nome: string
  preco: PrecoNaTela
  /** Quando o desconto acaba, em ISO 8601. */
  ate: string | null
}

export interface CapturaNaTela {
  miniatura: string
  inteira: string
}

export interface TrailerNaTela {
  nome: string
  imagem: string | null
  /** Endereço em HLS. */
  video: string
}

/** O que a loja da Steam mostra de um jogo, esteja ele na biblioteca ou não. */
export interface PaginaNaTela {
  /** Número do jogo na loja da Steam. */
  appId: string
  nome: string
  capa: string | null
  arte: string | null
  sobre: SobreOJogo | null
  generos: string[]
  gratis: boolean
  /** A primeira é a comum. Vazia se o jogo não estiver à venda no Brasil. */
  edicoes: EdicaoNaTela[]
  /** Todas as análises da Steam, em qualquer idioma. */
  notaDaSteam: { total: number; positivas: number } | null
  capturas: CapturaNaTela[]
  trailers: TrailerNaTela[]
}

/** Jogo achado na loja da Steam. */
export interface JogoDaLoja {
  appId: string
  nome: string
  capa: string | null
  preco: PrecoNaTela | null
  gratis: boolean
}

/** O menor preço entre várias lojas, com o nome de quem o informa em `loja`. */
export interface OfertaNaTela extends PrecoNaTela {
  loja: string
  /** Código da moeda. */
  moeda: string
  endereco: string
}

export const LETRAS_NA_ANALISE = 2000

export interface AnaliseNaTela {
  id: string
  autor: PessoaNaTela | null
  minha: boolean
  recomenda: boolean
  texto: string
  spoiler: boolean
  segundos: number | null
  /** Data em ISO 8601. */
  em: string
  /** Quantas pessoas acharam útil. */
  uteis: number
  /** A própria pessoa achou útil. */
  util: boolean
}

export interface AnalisesNaTela {
  /** Contam todas, sem olhar o filtro. */
  total: number
  recomendam: number
  minha: AnaliseNaTela | null
  /** Sem a da própria pessoa, até 20 por vez. */
  analises: AnaliseNaTela[]
}

export interface FiltroDasAnalises {
  ordem: 'uteis' | 'novas'
  /** `null` mostra as duas. */
  recomenda: boolean | null
}

export interface AnaliseEscrita {
  recomenda: boolean
  texto: string
  spoiler: boolean
  segundos: number | null
}

export interface ModNaTela {
  id: string
  nome: string
  resumo: string
  imagem: string | null
  inscritos: number
}

export interface AlertaNaTela {
  appId: string
  nome: string
  /** Preço que a pessoa espera. */
  centavos: number
  /** Preço de agora na Steam, ou `null` se ela não disser. */
  preco: PrecoNaTela | null
  /** O preço chegou aonde a pessoa queria. */
  chegou: boolean
}

/** Lugares fora do Kymera que a página do jogo abre. */
export type LugarFora =
  | { tipo: 'steam'; appId: string }
  | { tipo: 'oficina'; appId: string }
  | { tipo: 'mod'; id: string }
  /** Só vale um endereço que `outrasLojas` tenha devolvido. */
  | { tipo: 'oferta'; endereco: string }
  | { tipo: 'xbox' | 'playstation'; nome: string }
  | { tipo: 'nexus' | 'ggdeals' }

/** A página de um jogo. O computador e o celular usam a mesma implementação. */
export interface ApiDaPagina {
  /** Recebe o id da biblioteca. A página é `null` se a loja da Steam não tiver o jogo. */
  ver(jogo: string): Promise<ResultadoCom<{ pagina: PaginaNaTela | null }>>
  /** O mesmo, para um jogo que não está na biblioteca. */
  verDaLoja(appId: string): Promise<ResultadoCom<{ pagina: PaginaNaTela | null }>>
  buscar(texto: string): Promise<ResultadoCom<{ jogos: JogoDaLoja[] }>>
  /** `null` enquanto o servidor não tiver de onde tirar esses preços. */
  outrasLojas(appId: string): Promise<ResultadoCom<{ ofertas: OfertaNaTela[] | null }>>
  analises(appId: string, filtro: FiltroDasAnalises, pular: number): Promise<ResultadoCom<AnalisesNaTela>>
  /** Em português. `proxima` pede as seguintes, ou é `null` no fim. */
  analisesDaSteam(
    appId: string,
    filtro: FiltroDasAnalises,
    proxima?: string
  ): Promise<ResultadoCom<{ analises: AnaliseNaTela[]; proxima: string | null }>>
  /** Cada pessoa tem uma por jogo. Escrever de novo muda a que existe. */
  escreverAnalise(appId: string, analise: AnaliseEscrita): Promise<Resultado>
  apagarAnalise(id: string): Promise<Resultado>
  votar(id: string, util: boolean): Promise<Resultado>
  /** Mods da Oficina da Steam, 24 por página. */
  mods(appId: string, busca: string, pagina: number): Promise<ResultadoCom<{ total: number; mods: ModNaTela[] }>>
  /** Recebe o id da biblioteca. A lista é a de agora na Steam, ou `null` se ela não tiver o jogo. */
  conquistas(jogo: string): Promise<ResultadoCom<{ lista: ListaDaSteam | null }>>
  verAlertas(): Promise<ResultadoCom<{ alertas: AlertaNaTela[] }>>
  criarAlerta(appId: string, centavos: number): Promise<Resultado>
  apagarAlerta(appId: string): Promise<Resultado>
  abrirFora(lugar: LugarFora): Promise<Resultado>
}

export const ACOES_DA_PAGINA = [
  'ver',
  'verDaLoja',
  'buscar',
  'outrasLojas',
  'analises',
  'analisesDaSteam',
  'escreverAnalise',
  'apagarAnalise',
  'votar',
  'mods',
  'conquistas',
  'verAlertas',
  'criarAlerta',
  'apagarAlerta',
  'abrirFora'
] as const satisfies (keyof ApiDaPagina)[]

/** Mod que a pessoa pôs em um jogo deste computador. */
export interface ModIncluido {
  id: string
  nome: string
  /** Data em ISO 8601. */
  quando: string
  ligado: boolean
  arquivos: number
}

/** O que vai acontecer se a pessoa confirmar. Nada foi gravado ainda. */
export interface ModEscolhido {
  nome: string
  arquivos: number
  tamanho: number
  /** Pasta do jogo em que os arquivos entram. */
  destino: string
  /** Quantos arquivos do jogo serão trocados. */
  troca: number
  /** Os primeiros arquivos, a partir da pasta do jogo. */
  exemplos: string[]
}

/** Só no computador, porque mexe na pasta do jogo. */
export interface ApiDosMods {
  ver(jogo: string): Promise<{ instalado: boolean; mods: ModIncluido[] }>
  /** Abre a janela do sistema. O mod é `null` se a pessoa desistir. */
  escolher(jogo: string, tipo: 'zip' | 'pasta'): Promise<ResultadoCom<{ mod: ModEscolhido | null }>>
  /** Troca a pasta em que o mod escolhido entra. */
  escolherDestino(): Promise<ResultadoCom<{ mod: ModEscolhido | null }>>
  /** Põe no jogo o mod escolhido por último. */
  incluir(nome: string): Promise<Resultado>
  /** Desligar devolve os arquivos do jogo e guarda os do mod. */
  ligar(jogo: string, mod: string, ligado: boolean): Promise<Resultado>
  remover(jogo: string, mod: string): Promise<Resultado>
}

export const ACOES_DOS_MODS = [
  'ver',
  'escolher',
  'escolherDestino',
  'incluir',
  'ligar',
  'remover'
] as const satisfies (keyof ApiDosMods)[]

/** Começo do id de um jogo do RetroAchievements que não está na biblioteca. */
export const PREFIXO_RETRO = 'retro:'

export interface JogoDoRetro {
  /** Número do jogo no site. */
  id: number
  nome: string
  console: string
  icone: string | null
  feitas: number
  total: number
  /** Data da última conquista, em ISO 8601. */
  ultima: string | null
}

export interface EmuladorAberto {
  nome: string
  /** O emulador fala com o RetroAchievements. */
  temConquistas: boolean
}

/** Conta do RetroAchievements e o que ela tem. */
export interface RetroNaTela {
  /** `null` para quem não a ligou. */
  conta: { nome: string; foto: string | null; pontos: number; pontosCasuais: number } | null
  atualizando: boolean
  /** Por que a última atualização falhou. */
  erro: string | null
  /** Só no computador. */
  emulador: EmuladorAberto | null
  /** O jogo aberto no emulador, segundo o site. Só no computador. */
  jogando: { nome: string; console: string } | null
  /** Do jogo com a conquista mais nova ao mais antigo. */
  jogos: JogoDoRetro[]
}

/** Página do site, ou o número de um jogo. */
export type LugarDoRetro = 'inicio' | 'chave' | 'emuladores' | number

/** O Kymera só lê: quem desbloqueia as conquistas é o emulador. */
export interface ApiDoRetro {
  ver(): Promise<RetroNaTela>
  /** A chave é a "Web API Key" do site. A ligação vale em todos os aparelhos da conta do Kymera. */
  ligar(nome: string, chave: string): Promise<Resultado>
  desligar(): Promise<Resultado>
  atualizar(): Promise<Resultado>
  verJogo(id: number): Promise<ResultadoConquistas>
  abrirFora(lugar: LugarDoRetro): Promise<Resultado>
}

export const ACOES_DO_RETRO = [
  'ver',
  'ligar',
  'desligar',
  'atualizar',
  'verJogo',
  'abrirFora'
] as const satisfies (keyof ApiDoRetro)[]

/** Tudo o que a interface pode pedir ao processo principal. */
export interface ApiKymera {
  infoApp(): Promise<InfoApp>
  /** Guarda o idioma e abre a interface de novo, já nele. */
  mudarIdioma(idioma: Idioma): Promise<void>
  alternarTelaCheia(): Promise<void>
  listarJogos(): Promise<JogoNaTela[]>
  escolherExecutavel(): Promise<ExecutavelEscolhido | null>
  /** Procura programas na pasta que a pessoa escolher. */
  escolherPastaDoJogo(): Promise<PastaDeJogo | null>
  escolherRom(): Promise<ExecutavelEscolhido | null>
  /** Emuladores já usados na biblioteca e, no Linux, os instalados pelo sistema. */
  verEmuladores(): Promise<EmuladorNaTela[]>
  escolherEmulador(): Promise<EmuladorNaTela | null>
  /** Núcleo do RetroArch. */
  escolherNucleo(): Promise<string | null>
  adicionarJogo(nome: string, executavel: string, como?: ComoAbrir): Promise<Resultado>
  renomearJogo(id: string, nome: string): Promise<Resultado>
  removerJogo(id: string): Promise<Resultado>
  favoritarJogo(id: string, favorito: boolean): Promise<Resultado>
  /** Abre o jogo. Se ele não estiver instalado, abre a instalação na Steam. */
  abrirJogo(id: string): Promise<Resultado>
  /** Traz os jogos da Steam, da Epic, da GOG e do Battle.net, e passa a acompanhá-los. */
  importarJogos(): Promise<Resultado>
  /** Avisa quando a biblioteca muda. Devolve a função que cancela o aviso. */
  aoMudarJogos(avisar: (jogos: JogoNaTela[]) => void): () => void
  /** Cada conquista de um jogo que tem `conquistas`. */
  verConquistas(id: string): Promise<ResultadoConquistas>
  /** Todas as conquistas feitas. Elas chegam aos poucos depois do login. */
  verColecao(): Promise<ConquistaFeita[]>
  aoMudarColecao(avisar: (colecao: ConquistaFeita[]) => void): () => void
  /** `null` quando não há nada chegando. */
  verCarregamento(): Promise<Carregamento | null>
  aoMudarCarregamento(avisar: (carregamento: Carregamento | null) => void): () => void
  verConta(): Promise<ContaNaTela>
  /**
   * Abre o navegador. Termina quando a pessoa entra, cancela ou demora demais. Quem já está em uma
   * conta liga mais um login a ela.
   */
  entrar(provedor: Exclude<Provedor, 'email'>): Promise<ResultadoLogin>
  /** Envia um código de 6 números. `humano` é o que a página de verificação entregou. */
  pedirCodigoEmail(email: string, humano: string | null): Promise<Resultado>
  /** Entra, ou liga o e-mail à conta, com o código recebido. */
  entrarComEmail(numero: string): Promise<ResultadoLogin>
  /** Junta à conta atual a outra conta do último login recusado. */
  juntarContas(): Promise<ResultadoLogin>
  desligarLogin(provedor: Provedor): Promise<Resultado>
  escolherNome(nome: string): Promise<Resultado>
  editarPerfil(mudancas: MudancasDoPerfil): Promise<Resultado>
  cancelarEntrada(): Promise<void>
  sair(): Promise<void>
  aoMudarConta(avisar: (conta: ContaNaTela) => void): () => void
  verAmigos(): Promise<AmigosNaTela>
  aoMudarAmigos(avisar: (amigos: AmigosNaTela) => void): () => void
  /** Chegou um pedido de amizade, com o nome de quem pediu. */
  aoReceberPedido(avisar: (nome: string) => void): () => void
  adicionarAmigo(codigo: string): Promise<Resultado>
  aceitarAmigo(id: string): Promise<Resultado>
  /** Recusa ou cancela um pedido, ou desfaz a amizade. */
  desfazerAmigo(id: string): Promise<Resultado>
  copiarCodigo(): Promise<void>
  /** O código antigo deixa de valer. */
  trocarCodigo(): Promise<Resultado>
  mudarModo(modo: Modo): Promise<Resultado>
  /** Começa ou para de ler a música do Spotify e de mostrá-la aos amigos. */
  mostrarMusica(mostrar: boolean): Promise<Resultado>
  /** Abre a música no Spotify. */
  ouvirMusica(musica: Musica): Promise<Resultado>
  /** Apaga do servidor a conta, com os logins e os amigos, e sai dela. */
  apagarDadosDeAmigos(): Promise<Resultado>
  /** Da mais recente para a mais antiga. Só entram os amigos com quem já há mensagens. */
  verConversas(): Promise<ConversaNaTela[]>
  /** Avisa também quando muda só o conteúdo de uma conversa. */
  aoMudarConversas(avisar: (conversas: ConversaNaTela[]) => void): () => void
  /** Mensagens em ordem, até 50. Com `antes`, as anteriores a essa mensagem. */
  lerConversa(amigo: string, antes?: number): Promise<ResultadoMensagens>
  /** A chave é um UUID. Repetir o envio com a mesma chave não duplica a mensagem. */
  enviarMensagem(amigo: string, mensagem: MensagemNova, chave: string): Promise<ResultadoEnvio>
  marcarLida(amigo: string, ate: number): Promise<Resultado>
  /** Apaga para os dois. */
  apagarMensagem(id: number): Promise<Resultado>
  /** Põe ou tira a própria reação em uma mensagem de um amigo. */
  reagirNaConversa(mensagem: number, emoji: string, por: boolean): Promise<Resultado>
  anexos: ApiDosAnexos
  aoMudarAnexos(avisar: (anexos: AnexosNaTela) => void): () => void
  servidores: ApiDosServidores
  aoMudarServidores(avisar: (servidores: ServidorNaTela[]) => void): () => void
  /** O código do link de convite que abriu o Kymera, uma vez só. */
  pegarConvite(): Promise<string | null>
  /** Avisa que há um convite para pegar. */
  aoReceberConvite(avisar: () => void): () => void
  partidas: ApiDasPartidas
  /** Avisa quando a lista de partidas da pessoa muda. */
  aoMudarPartidas(avisar: (partidas: PartidaNaTela[]) => void): () => void
  /** Avisa qual partida mudou, mesmo fora da lista, para os cartões abertos. */
  aoMudarPartida(avisar: (codigo: string) => void): () => void
  /** O código da partida que a pessoa abriu por um link ou um aviso, uma vez só. */
  pegarPartida(): Promise<string | null>
  aoReceberPartida(avisar: () => void): () => void
  /** Avisa qual canal recebeu ou perdeu mensagens. */
  aoMudarCanal(avisar: (canal: number) => void): () => void
  voz: ApiDaVoz
  tela: ApiDaTela
  aoMudarVoz(avisar: (estado: EstadoDaVoz) => void): () => void
  aoAvisarVoz(avisar: (aviso: AvisoDaVoz) => void): () => void
  /** Só no computador: o que aparece por cima do jogo. */
  overlay: ApiDoOverlay
  aoMudarOverlay(avisar: (overlay: OverlayNaTela) => void): () => void
  aoMudarVezDoOverlay(avisar: (vez: VezDoOverlay) => void): () => void
  aoPedirNoOverlay(avisar: (pedido: PedidoAoKymera) => void): () => void
  aoSinalizarOverlay(avisar: (dados: { janela: JanelaDoOverlay; sinal: SinalDoVideo }) => void): () => void
  copiarTexto(texto: string): Promise<void>
  administracao: ApiDaAdministracao
  protecao: ApiDaProtecao
  perfis: ApiDosPerfis
  pagina: ApiDaPagina
  /** Falta no celular. */
  mods?: ApiDosMods
  retro: ApiDoRetro
  aoMudarRetro(avisar: (retro: RetroNaTela) => void): () => void
  saves: ApiDosSaves
  aoMudarSaves(avisar: (saves: SavesNaTela) => void): () => void
  /** Só no computador: a pessoa clicou no aviso de uma mensagem. */
  aoAbrirConversa(avisar: (amigo: string) => void): () => void
  /** Só no computador: a pessoa clicou no aviso de um pedido de amizade. */
  aoAbrirAmigos(avisar: () => void): () => void
  /** A pessoa clicou no aviso de um save que não foi guardado. */
  aoAbrirSaves(avisar: () => void): () => void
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
  mudarIdioma: 'app:idioma',
  telaCheia: 'app:tela-cheia',
  listarJogos: 'jogos:listar',
  escolherExecutavel: 'jogos:escolher-executavel',
  adicionarJogo: 'jogos:adicionar',
  renomearJogo: 'jogos:renomear',
  removerJogo: 'jogos:remover',
  favoritarJogo: 'jogos:favoritar',
  abrirJogo: 'jogos:abrir',
  escolherPastaDoJogo: 'jogos:escolher-pasta',
  escolherRom: 'jogos:escolher-rom',
  verEmuladores: 'jogos:ver-emuladores',
  escolherEmulador: 'jogos:escolher-emulador',
  escolherNucleo: 'jogos:escolher-nucleo',
  importarJogos: 'jogos:importar',
  jogosMudaram: 'jogos:mudaram',
  verConquistas: 'conta:conquistas',
  pagina: 'pagina:pedir',
  mods: 'mods:pedir',
  verColecao: 'colecao:ver',
  colecaoMudou: 'colecao:mudou',
  verCarregamento: 'carregamento:ver',
  carregamentoMudou: 'carregamento:mudou',
  verConta: 'conta:ver',
  entrar: 'conta:entrar',
  pedirCodigoEmail: 'conta:pedir-codigo-email',
  entrarComEmail: 'conta:entrar-com-email',
  juntarContas: 'conta:juntar',
  desligarLogin: 'conta:desligar-login',
  escolherNome: 'conta:escolher-nome',
  editarPerfil: 'conta:editar-perfil',
  cancelarEntrada: 'conta:cancelar',
  sair: 'conta:sair',
  contaMudou: 'conta:mudou',
  verAmigos: 'amigos:ver',
  amigosMudaram: 'amigos:mudaram',
  pedidoChegou: 'amigos:pedido',
  abrirAmigos: 'amigos:abrir',
  adicionarAmigo: 'amigos:adicionar',
  aceitarAmigo: 'amigos:aceitar',
  desfazerAmigo: 'amigos:desfazer',
  copiarCodigo: 'amigos:copiar-codigo',
  trocarCodigo: 'amigos:trocar-codigo',
  mudarModo: 'amigos:mudar-modo',
  mostrarMusica: 'amigos:mostrar-musica',
  ouvirMusica: 'amigos:ouvir-musica',
  apagarDadosDeAmigos: 'amigos:apagar',
  verConversas: 'conversas:ver',
  conversasMudaram: 'conversas:mudaram',
  lerConversa: 'conversas:ler',
  enviarMensagem: 'conversas:enviar',
  marcarLida: 'conversas:lida',
  apagarMensagem: 'conversas:apagar',
  reagirNaConversa: 'conversas:reagir',
  abrirConversa: 'conversas:abrir',
  abrirSaves: 'saves:abrir',
  anexos: 'anexos:pedir',
  anexosMudaram: 'anexos:mudaram',
  servidores: 'servidores:pedir',
  servidoresMudaram: 'servidores:mudaram',
  canalMudou: 'servidores:canal-mudou',
  pegarConvite: 'servidores:pegar-convite',
  conviteChegou: 'servidores:convite-chegou',
  partidas: 'partidas:pedir',
  partidasMudaram: 'partidas:mudaram',
  partidaMudou: 'partidas:mudou',
  pegarPartida: 'partidas:pegar',
  partidaChegou: 'partidas:chegou',
  voz: 'voz:pedir',
  tela: 'tela:pedir',
  vozMudou: 'voz:mudou',
  vozAvisou: 'voz:avisou',
  overlay: 'overlay:kymera',
  overlayMudou: 'overlay:mudou',
  overlayVez: 'overlay:vez',
  overlayPediu: 'overlay:pediu',
  overlaySinalizou: 'overlay:sinalizou',
  copiarTexto: 'app:copiar',
  administracao: 'administracao:pedir',
  protecao: 'protecao:pedir',
  perfis: 'perfis:pedir',
  retro: 'retro:pedir',
  retroMudou: 'retro:mudou',
  saves: 'saves:pedir',
  savesMudaram: 'saves:mudaram',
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
