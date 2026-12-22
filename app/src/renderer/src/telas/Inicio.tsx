import { Library } from 'lucide-react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { BotaoJogar } from '../componentes/BotaoJogar'
import { formatarTempo, formatarUltimaVez } from '../formato'

interface Props {
  jogos: JogoNaTela[]
  abrirBiblioteca: () => void
  aoFalhar: (erro: string) => void
}

function ultimoJogado(jogos: JogoNaTela[]): JogoNaTela | undefined {
  return jogos
    .filter((j) => j.ultimaVez)
    .sort((a, b) => b.ultimaVez!.localeCompare(a.ultimaVez!))[0]
}

export function Inicio({ jogos, abrirBiblioteca, aoFalhar }: Props) {
  const jogo = ultimoJogado(jogos)
  if (jogo) {
    return (
      <section className="destaque">
        <h1>{jogo.nome}</h1>
        <p>
          {formatarTempo(jogo.segundosJogados)} · {formatarUltimaVez(jogo.ultimaVez)}
        </p>
        <BotaoJogar jogo={jogo} aoFalhar={aoFalhar} />
      </section>
    )
  }
  return (
    <section className="destaque">
      <h1>Seus jogos, em um só lugar.</h1>
      <p>O último jogo que você abrir aparece aqui, pronto para continuar.</p>
      <button type="button" className="principal" onClick={abrirBiblioteca}>
        <Library aria-hidden size={18} />
        Abrir biblioteca
      </button>
    </section>
  )
}
