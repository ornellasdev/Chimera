import { Clock, Trophy } from 'lucide-react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { formatarResumo } from '../formato'
import { Moldura } from './CartaoJogo'

interface Props {
  jogo: JogoNaTela
  legenda: 'horas' | 'conquistas'
  aoAbrir: (id: string) => void
  aoFalhar: (erro: string) => void
}

/** Capa com uma informação só, para as fileiras. */
export function CartaoSimples({ jogo, legenda, aoAbrir, aoFalhar }: Props) {
  const { conquistas } = jogo
  return (
    <li className="cartao simples">
      <Moldura jogo={jogo} aoAbrir={aoAbrir} aoFalhar={aoFalhar} />
      <p>
        {legenda === 'conquistas' && conquistas ? (
          <>
            <Trophy aria-hidden size={17} />
            {conquistas.feitas.toLocaleString('pt-BR')} de {conquistas.total.toLocaleString('pt-BR')}
          </>
        ) : (
          <>
            <Clock aria-hidden size={17} />
            {formatarResumo(jogo)}
          </>
        )}
      </p>
    </li>
  )
}
