import type { JogoNaTela } from '@app/compartilhado/api'
import { Arte } from '@app/renderer/src/componentes/Imagens'
import { DadosDoJogo } from '@app/renderer/src/telas/Inicio'
import { jogadosRecentemente, maisJogados, pertoDeCompletar } from '@app/renderer/src/jogos'
import { Cabecalho } from '../Cabecalho'
import { Fileira } from '../Cartao'

interface Props {
  jogos: JogoNaTela[]
  aoAbrir: (id: string) => void
  aoAtualizar: () => Promise<void>
  abrirBiblioteca: () => void
}

export function Inicio({ jogos, aoAbrir, aoAtualizar, abrirBiblioteca }: Props) {
  const [ultimo, ...recentes] = jogadosRecentemente(jogos)
  return (
    <>
      <Cabecalho titulo="Início" aoAtualizar={aoAtualizar} />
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
          sua conta no Kymera do computador.
        </p>
      )}
      <Fileira titulo="Jogados recentemente" jogos={recentes} mais={abrirBiblioteca} aoAbrir={aoAbrir} />
      <Fileira titulo="Favoritos" jogos={jogos.filter((j) => j.favorito)} aoAbrir={aoAbrir} />
      <Fileira titulo="Perto dos 100%" jogos={pertoDeCompletar(jogos)} legenda="conquistas" aoAbrir={aoAbrir} />
      <Fileira titulo="Mais jogados" jogos={maisJogados(jogos)} aoAbrir={aoAbrir} />
    </>
  )
}
