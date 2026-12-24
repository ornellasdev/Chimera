import { createContext, useContext, useEffect, useState } from 'react'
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

/** Os servidores e o caminho até eles, para os convites que aparecem em qualquer tela. */
export const ContextoDosServidores = createContext<{ servidores: ServidorNaTela[]; abrirServidor: (id: string) => void }>({
  servidores: [],
  abrirServidor: () => {}
})
export const useMeusServidores = () => useContext(ContextoDosServidores)
