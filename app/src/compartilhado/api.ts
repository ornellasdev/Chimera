export interface InfoApp {
  versao: string
  sistema: 'windows' | 'linux' | 'outro'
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

export interface JogoNaTela {
  id: string
  origem: 'manual' | 'steam'
  nome: string
  segundosJogados: number
  ultimaVez: string | null
  adicionadoEm: string
  rodando: boolean
  /** Endereço da capa, quando existe uma neste computador. */
  capa: string | null
}

export interface ExecutavelEscolhido {
  caminho: string
  nomeSugerido: string
}

export type Resultado = { ok: true } | { ok: false; erro: string }

/** Tudo o que a interface pode pedir ao processo principal. */
export interface ApiChimera {
  infoApp(): Promise<InfoApp>
  listarJogos(): Promise<JogoNaTela[]>
  escolherExecutavel(): Promise<ExecutavelEscolhido | null>
  adicionarJogo(nome: string, executavel: string): Promise<Resultado>
  renomearJogo(id: string, nome: string): Promise<Resultado>
  removerJogo(id: string): Promise<Resultado>
  abrirJogo(id: string): Promise<Resultado>
  /** Traz os jogos instalados da Steam e passa a acompanhá-los. */
  importarSteam(): Promise<Resultado>
  /** Avisa quando a biblioteca muda. Devolve a função que cancela o aviso. */
  aoMudarJogos(avisar: (jogos: JogoNaTela[]) => void): () => void
}

export const CANAIS = {
  infoApp: 'app:info',
  listarJogos: 'jogos:listar',
  escolherExecutavel: 'jogos:escolher-executavel',
  adicionarJogo: 'jogos:adicionar',
  renomearJogo: 'jogos:renomear',
  removerJogo: 'jogos:remover',
  abrirJogo: 'jogos:abrir',
  importarSteam: 'jogos:importar-steam',
  jogosMudaram: 'jogos:mudaram'
} as const

/** Protocolo interno que entrega as capas à interface. */
export const PROTOCOLO_CAPA = 'capa'
