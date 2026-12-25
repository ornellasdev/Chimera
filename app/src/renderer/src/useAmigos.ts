import { useEffect, useState } from 'react'
import type { AmigosNaTela } from '../../compartilhado/api'
import { acompanhar } from './acompanhar'

/** Amigos sempre atualizados. É `null` até a primeira leitura terminar. */
export function useAmigos(): AmigosNaTela | null {
  const [amigos, setAmigos] = useState<AmigosNaTela | null>(null)

  useEffect(
    () => acompanhar(() => window.kymera.verAmigos(), (avisar) => window.kymera.aoMudarAmigos(avisar), setAmigos),
    []
  )

  return amigos
}
