import { useEffect, useState } from 'react'
import type { ConversaNaTela } from '../../compartilhado/api'

/** Conversas sempre atualizadas, da mais recente para a mais antiga. */
export function useConversas(): ConversaNaTela[] {
  const [conversas, setConversas] = useState<ConversaNaTela[]>([])

  useEffect(() => {
    const cancelar = window.kymera.aoMudarConversas(setConversas)
    void window.kymera.verConversas().then(setConversas)
    return cancelar
  }, [])

  return conversas
}
