import type { JogoNaTela } from '@app/compartilhado/api'
import type { ConquistaComJogo } from '@app/renderer/src/colecao'
import { TodasAsConquistas } from '@app/renderer/src/componentes/Conquistas'
import { RetroAchievements } from '@app/renderer/src/componentes/RetroAchievements'
import { contar } from '@app/renderer/src/formato'
import { pertoDeCompletar } from '@app/renderer/src/jogos'
import { Cabecalho } from '../Cabecalho'
import { Fileira } from '../Cartao'

interface Props {
  jogos: JogoNaTela[]
  colecao: ConquistaComJogo[]
  aoAbrir: (id: string) => void
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
}

export function Conquistas({ jogos, colecao, aoAbrir, aoVoltar, aoFalhar }: Props) {
  const total = jogos.reduce((soma, j) => soma + (j.conquistas?.feitas ?? 0), 0)
  return (
    <>
      <Cabecalho
        titulo="Conquistas"
        detalhe={total > 0 ? contar(total, 'conquista', 'conquistas') : undefined}
        aoVoltar={aoVoltar}
      />
      <Fileira titulo="Perto dos 100%" jogos={pertoDeCompletar(jogos)} legenda="conquistas" aoAbrir={aoAbrir} />
      <RetroAchievements aoFalhar={aoFalhar} />
      <TodasAsConquistas conquistas={colecao} aoAbrir={aoAbrir} />
    </>
  )
}
