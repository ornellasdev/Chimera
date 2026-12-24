import { createContext, useContext, useEffect, useState } from 'react'
import type { CopiaNaTela, SaveNaTela, SavesNaTela } from '../../compartilhado/api'

/** Saves sempre atualizados. É `null` até a primeira leitura terminar. */
export function useSavesDoComputador(): SavesNaTela | null {
  const [saves, setSaves] = useState<SavesNaTela | null>(null)

  useEffect(() => {
    const cancelar = window.kymera.aoMudarSaves(setSaves)
    void window.kymera.saves.ver().then(setSaves)
    return cancelar
  }, [])

  return saves
}

/** Para os botões de jogar, que ficam em muitas telas. */
export const ContextoDosSaves = createContext<SavesNaTela | null>(null)
export const useSaves = () => useContext(ContextoDosSaves)

/** Saves de outros computadores que esperam uma escolha e podem vir para este. */
export const copiasDeFora = ({ situacao, copias }: SaveNaTela): CopiaNaTela[] =>
  situacao === 'nova' || situacao === 'escolher'
    ? copias.filter((c) => c.atual && c.serve && !c.esteComputador)
    : []
