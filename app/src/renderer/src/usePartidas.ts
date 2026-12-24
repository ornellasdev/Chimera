import { createContext, useContext, useEffect, useState } from 'react'
import type { JogoNaTela, PartidaNaTela } from '../../compartilhado/api'

/** O que já vem preenchido em uma partida nova. */
export interface Rascunho {
  /** Nome do jogo. */
  jogo?: string
  /** Ids de amigos. */
  amigos?: string[]
  /** Canal de texto que recebe o convite. */
  canal?: number
}

/** Partidas da pessoa e as dos servidores dela, enquanto uma lista estiver na tela. É `null` até chegarem. */
export function useListaDePartidas(): PartidaNaTela[] | null {
  const [partidas, setPartidas] = useState<PartidaNaTela[] | null>(null)
  useEffect(() => {
    let atual = true
    const buscar = () => void window.kymera.partidas.listar().then((lista) => atual && setPartidas(lista))
    const cancelar = [window.kymera.aoMudarPartidas(setPartidas), window.kymera.aoMudarPartida(buscar)]
    buscar()
    return () => {
      atual = false
      for (const parar of cancelar) parar()
    }
  }, [])
  return partidas
}

/** As partidas podem ser criadas e abertas de qualquer tela. */
export const ContextoDasPartidas = createContext<{
  jogos: JogoNaTela[]
  /** Abre a tela de criar. */
  criar: (rascunho?: Rascunho) => void
}>({ jogos: [], criar: () => {} })
export const usePartidas = () => useContext(ContextoDasPartidas)
