import type { JogoDoRetro, JogoNaTela } from '../../../compartilhado/api'
import type { ConquistaComJogo } from '../colecao'
import { TodasAsConquistas } from '../componentes/Conquistas'
import { Fileira } from '../componentes/Fileira'
import { RetroAchievements } from '../componentes/RetroAchievements'
import { contar } from '../formato'
import { contarConquistas, pertoDeCompletar } from '../jogos'
import { t } from '../../../compartilhado/idioma'

interface Props {
  jogos: JogoNaTela[]
  retro: JogoDoRetro[]
  colecao: ConquistaComJogo[]
  aoAbrir: (id: string) => void
  aoFalhar: (erro: string) => void
}

export function Conquistas({ jogos, retro, colecao, aoAbrir, aoFalhar }: Props) {
  const total = contarConquistas(jogos, retro).feitas
  return (
    <>
      <header className="cabecalho">
        <h1>{t('Conquistas')}</h1>
        {total > 0 && <span>{contar(total, t('conquista'), t('conquistas'))}</span>}
      </header>
      <Fileira
        titulo={t('Perto dos 100%')}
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
