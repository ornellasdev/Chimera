import { UserRound } from 'lucide-react'
import { useState } from 'react'
import type { ContaNaTela } from '../../../compartilhado/api'
import { iniciais } from '../formato'

export function Avatar({ conta }: { conta: Pick<ContaNaTela, 'nome' | 'avatar'> }) {
  /** Endereço que não abriu. Uma foto nova tem outro. */
  const [falhou, setFalhou] = useState<string | null>(null)
  return (
    <span className="avatar" aria-hidden>
      {conta.nome === null ? (
        <UserRound size={18} />
      ) : conta.avatar && conta.avatar !== falhou ? (
        <img src={conta.avatar} alt="" onError={() => setFalhou(conta.avatar)} />
      ) : (
        iniciais(conta.nome)
      )}
    </span>
  )
}
