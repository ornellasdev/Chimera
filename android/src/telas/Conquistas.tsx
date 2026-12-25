import type { JogoDoRetro, JogoNaTela } from '@app/compartilhado/api'
import type { ConquistaComJogo } from '@app/renderer/src/colecao'
import { TodasAsConquistas } from '@app/renderer/src/componentes/Conquistas'
import { RetroAchievements } from '@app/renderer/src/componentes/RetroAchievements'
import { contar } from '@app/renderer/src/formato'
import { contarConquistas, pertoDeCompletar } from '@app/renderer/src/jogos'
import { Cabecalho } from '../Cabecalho'
import { Fileira } from '../Cartao'

interface Props {
  jogos: JogoNaTela[]
  retro: JogoDoRetro[]
  colecao: ConquistaComJogo[]
  aoAbrir: (id: string) => void
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
}

export function Conquistas({ jogos, retro, colecao, aoAbrir, aoVoltar, aoFalhar }: Props) {
  const total = contarConquistas(jogos, retro).feitas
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
