import { EyeOff, Pencil, Trash2 } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { NOMES_DAS_LOJAS, formatarUso, iniciais, matiz } from '../formato'
import { BotaoJogar } from './BotaoJogar'

interface Props {
  jogo: JogoNaTela
  aoFalhar: (erro: string) => void
  aoRenomear: () => void
  aoRemover: () => void
}

export function CartaoJogo({ jogo, aoFalhar, aoRenomear, aoRemover }: Props) {
  const [semCapa, setSemCapa] = useState(false)
  const loja = NOMES_DAS_LOJAS[jogo.origem]
  const remover = loja ? 'Ocultar' : 'Remover'

  return (
    <li className="cartao">
      <div className="capa" style={{ '--matiz': matiz(jogo.id) } as CSSProperties} aria-hidden>
        {jogo.capa && !semCapa ? (
          <img src={jogo.capa} alt="" loading="lazy" onError={() => setSemCapa(true)} />
        ) : (
          iniciais(jogo.nome)
        )}
      </div>
      <h2 title={jogo.nome}>{jogo.nome}</h2>
      <p>
        {loja && `${loja} · `}
        {formatarUso(jogo)}
      </p>
      <div className="acoes">
        <BotaoJogar jogo={jogo} aoFalhar={aoFalhar} />
        {!loja && (
          <button
            type="button"
            className="icone"
            aria-label={`Renomear ${jogo.nome}`}
            title="Renomear"
            onClick={aoRenomear}
          >
            <Pencil aria-hidden size={17} />
          </button>
        )}
        <button
          type="button"
          className="icone"
          aria-label={`${remover} ${jogo.nome}`}
          title={jogo.rodando ? 'Feche o jogo antes de remover' : remover}
          disabled={jogo.rodando}
          onClick={aoRemover}
        >
          {loja ? <EyeOff aria-hidden size={17} /> : <Trash2 aria-hidden size={17} />}
        </button>
      </div>
    </li>
  )
}
