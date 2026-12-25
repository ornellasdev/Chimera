import { useEffect, useState } from 'react'
import type { ConversaNaTela } from '../../compartilhado/api'
import { acompanhar } from './acompanhar'

/** Conversas sempre atualizadas, da mais recente para a mais antiga. */
export function useConversas(): ConversaNaTela[] {
  const [conversas, setConversas] = useState<ConversaNaTela[]>([])

  useEffect(
    () => acompanhar(() => window.kymera.verConversas(), (avisar) => window.kymera.aoMudarConversas(avisar), setConversas),
    []
  )

  return conversas
}
