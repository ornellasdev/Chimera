import type { JogoNaTela } from '../../../compartilhado/api'
import type { ConquistaComJogo } from '../colecao'
import { TodasAsConquistas } from '../componentes/Conquistas'
import { Fileira } from '../componentes/Fileira'
import { RetroAchievements } from '../componentes/RetroAchievements'
import { contar } from '../formato'
import { pertoDeCompletar } from '../jogos'

interface Props {
  jogos: JogoNaTela[]
  colecao: ConquistaComJogo[]
  aoAbrir: (id: string) => void
  aoFalhar: (erro: string) => void
}

export function Conquistas({ jogos, colecao, aoAbrir, aoFalhar }: Props) {
  const total = jogos.reduce((soma, j) => soma + (j.conquistas?.feitas ?? 0), 0)
  return (
    <>
      <header className="cabecalho">
        <h1>Conquistas</h1>
        {total > 0 && <span>{contar(total, 'conquista', 'conquistas')}</span>}
      </header>
      <Fileira
        titulo="Perto dos 100%"
        jogos={pertoDeCompletar(jogos)}
        legenda="conquistas"
        aoAbrir={aoAbrir}
        aoFalhar={aoFalhar}
      />
      <RetroAchievements aoFalhar={aoFalhar} />
      <TodasAsConquistas conquistas={colecao} aoAbrir={aoAbrir} />
    </>
  )
}
