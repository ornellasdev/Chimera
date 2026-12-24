import { useEffect, useState } from 'react'
import type { Carregamento } from '../../compartilhado/api'

/** Andamento das conquistas que estão chegando, ou `null` quando não falta nada. */
export function useCarregamento(): Carregamento | null {
  const [carregamento, setCarregamento] = useState<Carregamento | null>(null)

  useEffect(() => {
    const cancelar = window.kymera.aoMudarCarregamento(setCarregamento)
    void window.kymera.verCarregamento().then(setCarregamento)
    return cancelar
  }, [])

  return carregamento
}
