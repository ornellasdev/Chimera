import { useEffect, useState } from 'react'
import type { JogoNaTela } from '../../compartilhado/api'

/** Biblioteca sempre atualizada. É `null` até a primeira leitura terminar. */
export function useJogos(): JogoNaTela[] | null {
  const [jogos, setJogos] = useState<JogoNaTela[] | null>(null)

  useEffect(() => {
    const cancelar = window.chimera.aoMudarJogos(setJogos)
    void window.chimera.listarJogos().then(setJogos)
    return cancelar
  }, [])

  return jogos
}
