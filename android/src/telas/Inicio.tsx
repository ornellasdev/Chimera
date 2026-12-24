import type { JogoNaTela } from '@app/compartilhado/api'
import { SeloAlpha } from '@app/renderer/src/componentes/Alpha'
import { Arte } from '@app/renderer/src/componentes/Imagens'
import { DadosDoJogo } from '@app/renderer/src/telas/Inicio'
import { jogadosRecentemente, maisJogados, pertoDeCompletar } from '@app/renderer/src/jogos'
import { Cabecalho } from '../Cabecalho'
import { Fileira } from '../Cartao'
import { JogosDoCelular } from '../JogosDoCelular'
import type { Motor } from '../motor/motor'

interface Props {
  motor: Motor
  jogos: JogoNaTela[]
  aoAbrir: (id: string) => void
  aoFalhar: (erro: string) => void
  aoAtualizar: () => Promise<void>
  abrirBiblioteca: () => void
}

export function Inicio({ motor, jogos, aoAbrir, aoFalhar, aoAtualizar, abrirBiblioteca }: Props) {
  const [ultimo, ...recentes] = jogadosRecentemente(jogos)
  return (
    <>
      <Cabecalho titulo="Início" aoAtualizar={aoAtualizar}>
        <SeloAlpha />
      </Cabecalho>
      {ultimo ? (
        <button type="button" className="destaque" onClick={() => aoAbrir(ultimo.id)}>
          <Arte key={ultimo.id} jogo={ultimo} />
          <span className="chamada">Jogado por último</span>
          <strong>{ultimo.nome}</strong>
          <DadosDoJogo jogo={ultimo} />
        </button>
      ) : (
        <p className="nota">
          O último jogo que você abrir na Steam aparece aqui. Se você entrou de outra forma, ligue a Steam à
          sua conta em Configurações.
        </p>
      )}
      <JogosDoCelular motor={motor} aoFalhar={aoFalhar} />
      <Fileira titulo="Jogados recentemente" jogos={recentes} mais={abrirBiblioteca} aoAbrir={aoAbrir} />
      <Fileira titulo="Favoritos" jogos={jogos.filter((j) => j.favorito)} aoAbrir={aoAbrir} />
      <Fileira titulo="Perto dos 100%" jogos={pertoDeCompletar(jogos)} legenda="conquistas" aoAbrir={aoAbrir} />
      <Fileira titulo="Mais jogados" jogos={maisJogados(jogos)} aoAbrir={aoAbrir} />
    </>
  )
}
