import { Clock, Library, Trophy } from 'lucide-react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { BotaoJogar } from '../componentes/BotaoJogar'
import { Fileira } from '../componentes/Fileira'
import { Arte } from '../componentes/Imagens'
import { IconeLoja } from '../componentes/Loja'
import { NOMES_DAS_LOJAS, formatarUso } from '../formato'
import { jogadosRecentemente, pertoDeCompletar, type Filtro } from '../jogos'

interface Props {
  jogos: JogoNaTela[]
  abrirBiblioteca: (filtro?: Filtro) => void
  aoAbrir: (id: string) => void
  aoFalhar: (erro: string) => void
}

export function Inicio({ jogos, abrirBiblioteca, aoAbrir, aoFalhar }: Props) {
  const [ultimo, ...recentes] = jogadosRecentemente(jogos)
  const comum = { aoAbrir, aoFalhar }
  if (!ultimo) {
    return (
      <section className="destaque vazia">
        <h1>Seus jogos, em um só lugar.</h1>
        <p>O último jogo que você abrir aparece aqui, pronto para continuar.</p>
        <div className="acoes">
          <button type="button" className="principal" onClick={() => abrirBiblioteca()}>
            <Library aria-hidden size={18} />
            Abrir biblioteca
          </button>
        </div>
      </section>
    )
  }
  return (
    <>
      <section className="destaque">
        <Arte key={ultimo.id} jogo={ultimo} />
        <p className="chamada">Continue jogando</p>
        <h1>{ultimo.nome}</h1>
        <DadosDoJogo jogo={ultimo} />
        <div className="acoes">
          <BotaoJogar jogo={ultimo} aoFalhar={aoFalhar} />
          <button type="button" className="secundario" onClick={() => aoAbrir(ultimo.id)}>
            Ver detalhes
          </button>
        </div>
      </section>
      <Fileira
        titulo="Jogados recentemente"
        jogos={recentes}
        mais={{ nome: 'Ver biblioteca', abrir: () => abrirBiblioteca() }}
        {...comum}
      />
      <Fileira
        titulo="Favoritos"
        jogos={jogos.filter((j) => j.favorito)}
        mais={{ nome: 'Ver favoritos', abrir: () => abrirBiblioteca('favoritos') }}
        {...comum}
      />
      <Fileira
        titulo="Perto dos 100%"
        jogos={pertoDeCompletar(jogos)}
        legenda="conquistas"
        {...comum}
      />
    </>
  )
}

export function DadosDoJogo({ jogo }: { jogo: JogoNaTela }) {
  const loja = NOMES_DAS_LOJAS[jogo.origem]
  return (
    <ul className="dados">
      {loja && (
        <li>
          <IconeLoja origem={jogo.origem} />
          {loja}
        </li>
      )}
      <li>
        <Clock aria-hidden size={16} />
        {formatarUso(jogo)}
      </li>
      {jogo.conquistas && (
        <li>
          <Trophy aria-hidden size={16} />
          {jogo.conquistas.feitas.toLocaleString('pt-BR')} de{' '}
          {jogo.conquistas.total.toLocaleString('pt-BR')} conquistas
        </li>
      )}
    </ul>
  )
}
