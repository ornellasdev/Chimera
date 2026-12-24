import { useEffect, useState } from 'react'
import type { ContaNaTela } from '../../compartilhado/api'
import { passarParaConta } from './useGuardado'

/** Conta sempre atualizada. É `null` até a primeira leitura terminar. */
export function useConta(): ContaNaTela | null {
  const [conta, setConta] = useState<ContaNaTela | null>(null)

  useEffect(() => {
    const receber = (nova: ContaNaTela) => {
      if (nova.id) passarParaConta(nova.id)
      setConta(nova)
    }
    const cancelar = window.kymera.aoMudarConta(receber)
    void window.kymera.verConta().then(receber)
    return cancelar
  }, [])

  return conta
}
