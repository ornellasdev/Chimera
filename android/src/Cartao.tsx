import { Clock, Trophy } from 'lucide-react'
import { memo } from 'react'
import type { JogoNaTela } from '@app/compartilhado/api'
import { Capa } from '@app/renderer/src/componentes/Imagens'
import { Progresso } from '@app/renderer/src/componentes/Progresso'
import { formatarResumo } from '@app/renderer/src/formato'
import { t } from '@app/compartilhado/idioma'

interface Props {
  jogo: JogoNaTela
  legenda?: 'horas' | 'conquistas'
  aoAbrir: (id: string) => void
}

/** O cartão inteiro é o botão, porque no celular não há mouse para mostrar outros. */
export const Cartao = memo(
  function Cartao({ jogo, legenda = 'horas', aoAbrir }: Props) {
    const { conquistas } = jogo
    return (
      <li className="cartao">
        <button type="button" onClick={() => aoAbrir(jogo.id)}>
          <Capa jogo={jogo} />
          <strong>{jogo.nome}</strong>
          {legenda === 'conquistas' && conquistas ? (
            <span className="legenda">
              <Trophy aria-hidden size={14} />
              {t('{feitas} de {total}', { feitas: conquistas.feitas, total: conquistas.total })}
            </span>
          ) : (
            <span className="legenda">
              <Clock aria-hidden size={14} />
              {formatarResumo(jogo)}
            </span>
          )}
          {conquistas && <Progresso {...conquistas} />}
        </button>
      </li>
    )
  },
  // A lista é refeita a cada resposta da Steam. Só o cartão que mudou é desenhado de novo.
  (antes, depois) =>
    antes.aoAbrir === depois.aoAbrir &&
    antes.legenda === depois.legenda &&
    JSON.stringify(antes.jogo) === JSON.stringify(depois.jogo)
)

const NA_FILEIRA = 12

interface PropsDaFileira {
  titulo: string
  jogos: JogoNaTela[]
  legenda?: 'horas' | 'conquistas'
  mais?: () => void
  aoAbrir: (id: string) => void
}

/** Capas que a pessoa arrasta para o lado. */
export function Fileira({ titulo, jogos, legenda, mais, aoAbrir }: PropsDaFileira) {
  if (jogos.length === 0) return null
  return (
    <section className="fileira" aria-label={titulo}>
      <header>
        <h2>{titulo}</h2>
        {mais && (
          <button type="button" className="mais" onClick={mais}>
            {t('Ver todos')}
          </button>
        )}
      </header>
      <ul>
        {jogos.slice(0, NA_FILEIRA).map((jogo) => (
          <Cartao key={jogo.id} jogo={jogo} legenda={legenda} aoAbrir={aoAbrir} />
        ))}
      </ul>
    </section>
  )
}
