import { Clock, Trophy } from 'lucide-react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { formatarResumo } from '../formato'
import { Moldura } from './CartaoJogo'
import { localidade, t } from '../../../compartilhado/idioma'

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
            {t('{feitas} de {total}', { feitas: conquistas.feitas.toLocaleString(localidade()), total: conquistas.total.toLocaleString(localidade()) })}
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
