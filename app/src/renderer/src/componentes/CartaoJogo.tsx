import { Pencil, Trash2 } from 'lucide-react'
import type { CSSProperties } from 'react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { formatarTempo, formatarUltimaVez, iniciais, matiz } from '../formato'
import { BotaoJogar } from './BotaoJogar'

interface Props {
  jogo: JogoNaTela
  aoFalhar: (erro: string) => void
  aoRenomear: () => void
  aoRemover: () => void
}

export function CartaoJogo({ jogo, aoFalhar, aoRenomear, aoRemover }: Props) {
  return (
    <li className="cartao">
      <div className="capa" style={{ '--matiz': matiz(jogo.id) } as CSSProperties} aria-hidden>
        {iniciais(jogo.nome)}
      </div>
      <h2 title={jogo.nome}>{jogo.nome}</h2>
      <p>
        {jogo.ultimaVez ? `${formatarTempo(jogo.segundosJogados)} · ` : ''}
        {formatarUltimaVez(jogo.ultimaVez)}
      </p>
      <div className="acoes">
        <BotaoJogar jogo={jogo} aoFalhar={aoFalhar} />
        <button type="button" className="icone" aria-label={`Renomear ${jogo.nome}`} title="Renomear" onClick={aoRenomear}>
          <Pencil aria-hidden size={17} />
        </button>
        <button
          type="button"
          className="icone"
          aria-label={`Remover ${jogo.nome}`}
          title={jogo.rodando ? 'Feche o jogo antes de remover' : 'Remover'}
          disabled={jogo.rodando}
          onClick={aoRemover}
        >
          <Trash2 aria-hidden size={17} />
        </button>
      </div>
    </li>
  )
}
