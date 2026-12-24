import { useState } from 'react'

/** O nome da preferência que é só de uma conta. */
export const daConta = (chave: string, conta: string | null) => (conta ? `${chave}-${conta}` : chave)

/** Preferência que cada conta tem a sua. */
const DAS_CONTAS = ['perfil-fundo']

/** O que foi escolhido antes de cada conta ter as próprias preferências fica com a primeira que abrir. */
export function passarParaConta(conta: string): void {
  for (const chave of DAS_CONTAS) {
    const valor = localStorage.getItem(chave)
    if (valor === null) continue
    if (localStorage.getItem(daConta(chave, conta)) === null) localStorage.setItem(daConta(chave, conta), valor)
    localStorage.removeItem(chave)
  }
}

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
