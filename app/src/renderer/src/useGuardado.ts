import { useState } from 'react'

/** Preferência de aparência que continua valendo depois de fechar o aplicativo. */
export function useGuardado(chave: string): [string | null, (valor: string | null) => void] {
  const [valor, setValor] = useState(() => localStorage.getItem(chave))
  const guardar = (novo: string | null) => {
    if (novo === null) localStorage.removeItem(chave)
    else localStorage.setItem(chave, novo)
    setValor(novo)
  }
  return [valor, guardar]
}
