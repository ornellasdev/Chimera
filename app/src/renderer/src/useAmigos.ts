import { useEffect, useState } from 'react'
import type { AmigosNaTela } from '../../compartilhado/api'

/** Amigos sempre atualizados. É `null` até a primeira leitura terminar. */
export function useAmigos(): AmigosNaTela | null {
  const [amigos, setAmigos] = useState<AmigosNaTela | null>(null)

  useEffect(() => {
    const cancelar = window.kymera.aoMudarAmigos(setAmigos)
    void window.kymera.verAmigos().then(setAmigos)
    return cancelar
  }, [])

  return amigos
}
