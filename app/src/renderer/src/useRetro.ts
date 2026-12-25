import { useEffect, useState } from 'react'
import type { RetroNaTela } from '../../compartilhado/api'

/** RetroAchievements sempre atualizado. É `null` até a primeira leitura terminar. */
export function useRetro(): RetroNaTela | null {
  const [retro, setRetro] = useState<RetroNaTela | null>(null)

  useEffect(() => {
    const cancelar = window.kymera.aoMudarRetro(setRetro)
    void window.kymera.retro.ver().then(setRetro)
    return cancelar
  }, [])

  return retro
}
