import { Trophy } from 'lucide-react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { NOMES_DAS_LOJAS, formatarResumo } from '../formato'
import { estaCompleto } from '../jogos'
import { BotaoFavorito } from './BotaoFavorito'
import { BotaoJogar } from './BotaoJogar'
import { Capa } from './Imagens'
import { Progresso } from './Progresso'
import { localidade, t } from '../../../compartilhado/idioma'

interface Props {
  jogo: JogoNaTela
  aoAbrir: (id: string) => void
  aoFalhar: (erro: string) => void
}

export function CartaoJogo({ jogo, aoAbrir, aoFalhar }: Props) {
  const loja = NOMES_DAS_LOJAS[jogo.origem]
  const { conquistas } = jogo
  return (
    <li className="cartao">
      <Moldura jogo={jogo} aoAbrir={aoAbrir} aoFalhar={aoFalhar} />
      <h3 title={jogo.nome}>{jogo.nome}</h3>
      <p>
        <span>
          {loja && `${loja} · `}
          {formatarResumo(jogo)}
        </span>
        {conquistas && (
          <span className={estaCompleto(jogo) ? 'trofeus completo' : 'trofeus'} title={t('Conquistas')}>
            <Trophy aria-hidden size={13} />
            <span className="so-leitor">{t('Conquistas:')} </span>
            {conquistas.feitas.toLocaleString(localidade())}/{conquistas.total.toLocaleString(localidade())}
          </span>
        )}
      </p>
      {conquistas && <Progresso {...conquistas} />}
    </li>
  )
}

/** Capa que abre a página do jogo, com os botões que aparecem ao passar o mouse. */
export function Moldura({ jogo, aoAbrir, aoFalhar }: Props) {
  return (
    <div className="moldura">
      <button
        type="button"
        className="abrir"
        aria-label={t('Ver {nome}', { nome: jogo.nome })}
        title={jogo.nome}
        onClick={() => aoAbrir(jogo.id)}
      >
        <Capa jogo={jogo} />
      </button>
      <BotaoFavorito jogo={jogo} aoFalhar={aoFalhar} />
      <BotaoJogar jogo={jogo} aoFalhar={aoFalhar} />
    </div>
  )
}
