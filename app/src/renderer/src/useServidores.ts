import { useEffect, useState } from 'react'
import type { ServidorNaTela } from '../../compartilhado/api'

/** Servidores da pessoa, sempre atualizados. */
export function useServidores(): ServidorNaTela[] {
  const [servidores, setServidores] = useState<ServidorNaTela[]>([])

  useEffect(() => {
    const cancelar = window.kymera.aoMudarServidores(setServidores)
    void window.kymera.servidores.ver().then(setServidores)
    return cancelar
  }, [])

  return servidores
}
