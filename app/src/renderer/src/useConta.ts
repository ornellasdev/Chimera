import { createContext, useContext, useEffect, useState } from 'react'
import type { ContaNaTela, PessoaNaTela } from '../../compartilhado/api'
import { passarParaConta } from './useGuardado'
import { t } from '../../compartilhado/idioma'

/** A própria pessoa, para as mensagens dela terem nome e foto. */
export const ContextoDaPessoa = createContext<PessoaNaTela>({ id: 'eu', nome: t('Você'), avatar: null })
export const usePessoa = () => useContext(ContextoDaPessoa)
export const pessoaDaConta = ({ id, nome, avatar, verificacao }: ContaNaTela): PessoaNaTela => ({
  id: id ?? 'eu',
  nome: nome ?? t('Você'),
  avatar,
  verificacao
})

/** Conta sempre atualizada. É `null` até a primeira leitura terminar. */
export function useConta(): ContaNaTela | null {
  const [conta, setConta] = useState<ContaNaTela | null>(null)

  useEffect(() => {
    const receber = (nova: ContaNaTela) => {
      if (nova.id) passarParaConta(nova.id)
      setConta(nova)
    }
    const cancelar = window.kymera.aoMudarConta(receber)
    void window.kymera.verConta().then(receber)
    return cancelar
  }, [])

  return conta
}
