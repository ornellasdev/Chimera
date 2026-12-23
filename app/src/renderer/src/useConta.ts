import { useEffect, useState } from 'react'
import type { ContaNaTela } from '../../compartilhado/api'

/** Conta sempre atualizada. É `null` até a primeira leitura terminar. */
export function useConta(): ContaNaTela | null {
  const [conta, setConta] = useState<ContaNaTela | null>(null)

  useEffect(() => {
    const cancelar = window.kymera.aoMudarConta(setConta)
    void window.kymera.verConta().then(setConta)
    return cancelar
  }, [])

  return conta
}
