import { createContext, useContext, useEffect, useState } from 'react'
import type { ServidorNaTela } from '../../compartilhado/api'
import { acompanhar } from './acompanhar'

/** Servidores da pessoa, sempre atualizados. */
export function useServidores(): ServidorNaTela[] {
  const [servidores, setServidores] = useState<ServidorNaTela[]>([])

  useEffect(
    () => acompanhar(() => window.kymera.servidores.ver(), (avisar) => window.kymera.aoMudarServidores(avisar), setServidores),
    []
  )

  return servidores
}

/** Os servidores e o caminho até eles, para os convites que aparecem em qualquer tela. */
export const ContextoDosServidores = createContext<{ servidores: ServidorNaTela[]; abrirServidor: (id: string) => void }>({
  servidores: [],
  abrirServidor: () => {}
})
export const useMeusServidores = () => useContext(ContextoDosServidores)
