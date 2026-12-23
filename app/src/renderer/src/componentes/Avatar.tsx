import { UserRound } from 'lucide-react'
import { useState } from 'react'
import { ENDERECO_AVATAR, type ContaNaTela } from '../../../compartilhado/api'
import { iniciais } from '../formato'

export function Avatar({ conta }: { conta: ContaNaTela }) {
  const [falhou, setFalhou] = useState(false)
  return (
    <span className="avatar" aria-hidden>
      {conta.nome === null ? (
        <UserRound size={18} />
      ) : conta.temAvatar && !falhou ? (
        <img src={ENDERECO_AVATAR} alt="" onError={() => setFalhou(true)} />
      ) : (
        iniciais(conta.nome)
      )}
    </span>
  )
}
