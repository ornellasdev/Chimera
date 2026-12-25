import type { PessoaNaTela, Resultado } from './api'
import { t } from './idioma'

/** O que pode ficar por cima do jogo com o painel fechado. */
export const PECAS = ['desempenho', 'voz', 'transmissao', 'chat', 'conquistas'] as const
export type Peca = (typeof PECAS)[number]

/** Onde a peça fica, de 0 (à esquerda ou no alto) a 1 (à direita ou embaixo). */
export interface Lugar {
  x: number
  y: number
}

export interface AjustesDoOverlay {
  fixadas: Record<Peca, boolean>
  lugares: Record<Peca, Lugar>
  /** De 0,3 a 1. */
  opacidade: number
  /** As mensagens fixadas mostram só quem escreveu. */
  ocultarMensagens: boolean
  /** O jogo abre com o MangoHud, que conta os quadros por dentro dele. Só no Linux. */
  fps: boolean
}

export interface ConfigDoOverlay {
  ligado: boolean
  /** No formato do Electron, como `Control+Shift+O`. */
  atalho: string
  geral: AjustesDoOverlay
  /** Jogos com ajustes próprios, pelo id na biblioteca. */
  jogos: Record<string, AjustesDoOverlay>
}

/** Como instalar o MangoHud, com os jogos de 32 bits quando o sistema tem o pacote: https://github.com/flightlessmango/MangoHud#installation---pre-packaged-binaries */
export const SISTEMAS_LINUX = {
  arch: { nome: t('Arch, CachyOS, Manjaro e parecidos'), comando: 'sudo pacman -S mangohud lib32-mangohud' },
  debian: { nome: t('Ubuntu, Debian, Mint e parecidos'), comando: 'sudo apt install mangohud' },
  fedora: { nome: t('Fedora e parecidos'), comando: 'sudo dnf install mangohud' },
  suse: { nome: 'openSUSE', comando: 'sudo zypper in mangohud mangohud-32bit' },
  solus: { nome: 'Solus', comando: 'sudo eopkg it mangohud' }
} as const
export type SistemaLinux = keyof typeof SISTEMAS_LINUX

export interface OverlayNaTela {
  config: ConfigDoOverlay
  /** Há um jogo aberto, ou a pessoa está experimentando. */
  ativo: boolean
  /** Outro programa já usa o atalho. */
  atalhoOcupado: boolean
  /** No Wayland, o atalho só chega ao Kymera quando o jogo usa o X11, como os do Proton. */
  wayland: boolean
  /** O sistema não tem como mostrar uma janela por cima dos jogos. */
  indisponivel: boolean
  /** Só o Linux conta os FPS. */
  fps: { instalado: boolean; opcoesDaSteam: string; sistema: SistemaLinux | null } | null
}

export interface PessoaNoOverlay extends PessoaNaTela {
  eu: boolean
  mudo: boolean
  surdo: boolean
  falando: boolean
  /** Está transmitindo a tela. */
  tela: boolean
  /** A pessoa está assistindo à tela dela. */
  vendo: boolean
  /** O volume do som da transmissão, de 0 a 1. */
  volume: number
}

export interface MensagemNoOverlay {
  id: number
  autor: PessoaNaTela
  minha: boolean
  texto: string
  em: string
}

/** O que a interface do Kymera conta ao overlay. */
export interface CenaDoOverlay {
  jogo: { id: string; nome: string; conquistas: { feitas: number; total: number } | null } | null
  /** As últimas conquistas feitas no jogo aberto. */
  conquistas: { nome: string; icone: string | null }[]
  sala: {
    nome: string
    detalhe: string | null
    situacao: 'entrando' | 'conectada' | 'voltando'
    mudo: boolean
    surdo: boolean
    transmitindo: boolean
  } | null
  pessoas: PessoaNoOverlay[]
  /** Amigo que está ligando agora. */
  ligando: PessoaNaTela | null
  chat: {
    lugares: { id: string; nome: string }[]
    aberto: string | null
    mensagens: MensagemNoOverlay[]
    erro: string | null
    /** O texto que não foi enviado, para a pessoa tentar de novo. */
    devolvido: string | null
  }
}

export const CENA_VAZIA: CenaDoOverlay = {
  jogo: null,
  conquistas: [],
  sala: null,
  pessoas: [],
  ligando: null,
  chat: { lugares: [], aberto: null, mensagens: [], erro: null, devolvido: null }
}

/** O que não dá para medir fica nulo e não aparece. */
export interface Desempenho {
  fps: number | null
  /** Uso do processador, de 0 a 100. */
  cpu: number | null
  gpu: number | null
  /** Temperatura da placa de vídeo, em graus Celsius. */
  temperatura: number | null
}

export interface AvisoNoOverlay {
  id: string
  titulo: string
  texto: string
  /** O nome do botão, no painel. */
  acao: string | null
  /** Ainda aparece por cima do jogo. Depois, fica só no painel. */
  recente: boolean
}

export interface EstadoDoOverlay {
  cena: CenaDoOverlay
  ajustes: AjustesDoOverlay
  atalho: string
  desempenho: Desempenho
  avisos: AvisoNoOverlay[]
}

/** As duas janelas: a que não recebe cliques, com o que está fixado, e o painel que o atalho abre. */
export type JanelaDoOverlay = 'fixo' | 'painel'

/** A transmissão chega ao overlay por uma conexão dentro do próprio computador. */
export type SinalDoVideo =
  | { tipo: 'pedir'; pessoa: string; vez: string }
  | { tipo: 'largar'; vez: string }
  | { tipo: 'oferta' | 'resposta'; vez: string; sdp: string }

/** O que a interface do Kymera faz a pedido do painel. */
export type PedidoAoKymera =
  | { tipo: 'microfone' | 'fone' | 'sair' | 'atender' | 'recusar' | 'transmitir' | 'parar-tela' }
  | { tipo: 'assistir' | 'parar-de-assistir'; pessoa: string }
  | { tipo: 'volume'; pessoa: string; volume: number }
  | { tipo: 'abrir-chat'; chat: string }
  | { tipo: 'enviar'; texto: string }

export type PedidoDoOverlay =
  | PedidoAoKymera
  | { tipo: 'pronto' | 'fechar' }
  | { tipo: 'fixar'; peca: Peca; fixada: boolean }
  | { tipo: 'opacidade'; opacidade: number }
  | { tipo: 'ocultar-mensagens'; ocultar: boolean }
  | { tipo: 'aviso'; id: string; fazer: boolean }
  | { tipo: 'sinal'; sinal: SinalDoVideo }

/** O que a interface do Kymera precisa saber para contar a cena. */
export interface VezDoOverlay {
  ativo: boolean
  /** O painel está aberto. */
  aberto: boolean
}

export interface ApiDoOverlay {
  ver(): Promise<OverlayNaTela>
  guardar(config: ConfigDoOverlay): Promise<Resultado>
  /** Abre o painel mesmo sem um jogo aberto. */
  experimentar(): Promise<Resultado>
  vez(): Promise<VezDoOverlay>
  contar(cena: CenaDoOverlay): Promise<void>
  sinalizar(janela: JanelaDoOverlay, sinal: SinalDoVideo): Promise<void>
  /** Traz a janela do Kymera para a frente. */
  mostrarKymera(): Promise<void>
}
export const ACOES_DO_OVERLAY = ['ver', 'guardar', 'experimentar', 'vez', 'contar', 'sinalizar', 'mostrarKymera'] as const satisfies readonly (keyof ApiDoOverlay)[]

/** A ponte da página do overlay, que não tem mais nada do Kymera ao alcance. */
export interface PonteDoOverlay {
  pedir(pedido: PedidoDoOverlay): void
  aoReceberEstado(avisar: (estado: EstadoDoOverlay) => void): () => void
  aoReceberSinal(avisar: (sinal: SinalDoVideo) => void): () => void
}

export const AJUSTES_PADRAO: AjustesDoOverlay = {
  fixadas: { desempenho: true, voz: true, transmissao: true, chat: false, conquistas: false },
  lugares: {
    desempenho: { x: 0, y: 0 },
    voz: { x: 0, y: 1 },
    transmissao: { x: 1, y: 0 },
    chat: { x: 1, y: 1 },
    conquistas: { x: 0, y: 0.5 }
  },
  opacidade: 0.8,
  ocultarMensagens: true,
  fps: false
}

export const ATALHO_PADRAO = 'Control+Shift+O'
export const CONFIG_PADRAO: ConfigDoOverlay = { ligado: true, atalho: ATALHO_PADRAO, geral: AJUSTES_PADRAO, jogos: {} }
export const OPACIDADE_MINIMA = 0.3

const objeto = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})
const entre = (v: unknown, menor: number, maior: number, padrao: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(maior, Math.max(menor, v)) : padrao
const sim = (v: unknown, padrao: boolean) => (typeof v === 'boolean' ? v : padrao)
const porPeca = <T>(ler: (peca: Peca) => T) => Object.fromEntries(PECAS.map((p) => [p, ler(p)])) as Record<Peca, T>

/** Uma tecla de letra, número ou F, com pelo menos Control, Alt ou Super. As teclas F também valem sozinhas. */
export const atalhoValido = (atalho: string) =>
  /^(?=(?:Shift\+)?F\d|.*(?:Control|Alt|Super)\+)(?:(?:Control|Alt|Shift|Super)\+)*(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4]))$/.test(atalho)

/** O atalho que a pessoa apertou, no formato do Electron. Nulo enquanto ele não estiver completo. */
export function lerTeclas(e: Pick<KeyboardEvent, 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey' | 'code'>): string | null {
  const tecla = /^(?:Key([A-Z])|Digit(\d)|(F\d+))$/.exec(e.code)
  const partes = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super', tecla?.[1] ?? tecla?.[2] ?? tecla?.[3]]
  const atalho = partes.filter(Boolean).join('+')
  return tecla && atalhoValido(atalho) ? atalho : null
}

export function lerAjustes(dados: unknown, padrao = AJUSTES_PADRAO): AjustesDoOverlay {
  const { fixadas, lugares, opacidade, ocultarMensagens, fps } = objeto(dados)
  return {
    fixadas: porPeca((p) => sim(objeto(fixadas)[p], padrao.fixadas[p])),
    lugares: porPeca((p) => {
      const { x, y } = objeto(objeto(lugares)[p])
      return { x: entre(x, 0, 1, padrao.lugares[p].x), y: entre(y, 0, 1, padrao.lugares[p].y) }
    }),
    opacidade: entre(opacidade, OPACIDADE_MINIMA, 1, padrao.opacidade),
    ocultarMensagens: sim(ocultarMensagens, padrao.ocultarMensagens),
    fps: sim(fps, padrao.fps)
  }
}

/** Aproveita o que valer do que foi lido do disco ou veio da interface. */
export function lerConfig(dados: unknown): ConfigDoOverlay {
  const { ligado, atalho, geral, jogos } = objeto(dados)
  return {
    ligado: sim(ligado, CONFIG_PADRAO.ligado),
    atalho: typeof atalho === 'string' && atalhoValido(atalho) ? atalho : ATALHO_PADRAO,
    geral: lerAjustes(geral),
    jogos: Object.fromEntries(Object.entries(objeto(jogos)).map(([id, ajustes]) => [id, lerAjustes(ajustes)]))
  }
}

export const ajustesDoJogo = (config: ConfigDoOverlay, jogo: string | null) => (jogo !== null && config.jogos[jogo]) || config.geral

/** O que está fixado e tem algo para mostrar agora. Sem nada, a janela some e não pesa no jogo. */
export function pecasNaTela({ cena, ajustes, desempenho }: EstadoDoOverlay): Peca[] {
  const tem: Record<Peca, boolean> = {
    desempenho: Object.values(desempenho).some((v) => v !== null),
    voz: cena.sala !== null,
    transmissao: cena.pessoas.some((p) => p.vendo),
    chat: cena.chat.mensagens.length > 0,
    conquistas: cena.jogo?.conquistas != null
  }
  return PECAS.filter((p) => ajustes.fixadas[p] && tem[p])
}

export const TECLAS: Record<string, string> = { Control: 'Ctrl', Super: 'Win' }
export const teclasDoAtalho = (atalho: string) => atalho.split('+').map((t) => TECLAS[t] ?? t)
