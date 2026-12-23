import { useEffect, useState } from 'react'
import type { AtualizacaoNaTela } from '../../compartilhado/api'

/** Atualização sempre em dia. É `null` até a primeira leitura terminar. */
export function useAtualizacao(): AtualizacaoNaTela | null {
  const [atualizacao, setAtualizacao] = useState<AtualizacaoNaTela | null>(null)

  useEffect(() => {
    const cancelar = window.kymera.aoMudarAtualizacao(setAtualizacao)
    void window.kymera.verAtualizacao().then(setAtualizacao)
    return cancelar
  }, [])

  return atualizacao
}
