import { createContext, useContext } from 'react'
import type { DenunciaNaTela, PessoaNaTela, TipoDaDenuncia } from '../../compartilhado/api'

/** O que a pessoa vai denunciar. */
export interface AlvoDaDenuncia {
  tipo: TipoDaDenuncia
  id: string
  /** Quem publicou, para também poder ser bloqueado. Falta em um servidor. */
  pessoa?: PessoaNaTela
  /** O nome do servidor. */
  servidor?: string
}

export interface Protecao {
  bloqueadas: PessoaNaTela[]
  denuncias: DenunciaNaTela[]
  denunciar(alvo: AlvoDaDenuncia): void
  /** Pergunta antes. */
  bloquear(pessoa: PessoaNaTela): void
  desbloquear(pessoa: PessoaNaTela): void
  verDenuncias(): void
}

/** Nulo para quem não entrou na conta. */
export const ContextoDaProtecao = createContext<Protecao | null>(null)
export const useProtecao = () => useContext(ContextoDaProtecao)
