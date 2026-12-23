import { Clock, Gamepad2, Gem, LogIn, Trophy, UserRound, type LucideIcon } from 'lucide-react'
import type { ContaNaTela, JogoNaTela } from '../../../compartilhado/api'
import { Avatar } from '../componentes/Avatar'
import { Fileira } from '../componentes/Fileira'
import { Arte } from '../componentes/Imagens'
import { Vazio } from '../componentes/Vazio'
import { escolherJogos, maisJogados, type Filtro, type Ordem } from '../jogos'

interface Props {
  conta: ContaNaTela
  jogos: JogoNaTela[]
  abrirBiblioteca: (filtro: Filtro, ordem?: Ordem) => void
  aoAbrir: (id: string) => void
  aoFalhar: (erro: string) => void
}

export function Perfil(props: Props) {
  const { conta, aoFalhar } = props
  const entrar = async () => {
    const resultado = await window.kymera.entrar()
    if (!resultado.ok) aoFalhar(resultado.erro)
  }

  if (conta.nome !== null) return <PerfilConectado {...props} nome={conta.nome} />
  return (
    <>
      <header className="cabecalho">
        <h1>Perfil</h1>
      </header>
      {conta.entrando ? (
        <Vazio
          icone={LogIn}
          titulo="Continue no navegador"
          texto="Entre na Steam pela página que abriu."
        >
          <div className="acoes">
            <button
              type="button"
              className="secundario"
              onClick={() => void window.kymera.cancelarEntrada()}
            >
              Cancelar
            </button>
          </div>
        </Vazio>
      ) : (
        <Vazio
          icone={UserRound}
          titulo="Você ainda não entrou"
          texto={
            conta.disponivel
              ? 'Entre com a Steam para ver seu perfil e todos os seus jogos, mesmo os não instalados.'
              : 'O login com a Steam chega em uma próxima versão.'
          }
        >
          {conta.disponivel && (
            <div className="acoes">
              <button type="button" className="principal" onClick={entrar}>
                <LogIn aria-hidden size={18} />
                Entrar com a Steam
              </button>
            </div>
          )}
        </Vazio>
      )}
    </>
  )
}

function PerfilConectado({
  conta,
  nome,
  jogos,
  abrirBiblioteca,
  aoAbrir,
  aoFalhar
}: Props & { nome: string }) {
  const jogados = maisJogados(jogos)
  const completos = escolherJogos(jogos, '', 'completos', 'recentes')
  const segundos = jogados.reduce((soma, j) => soma + j.segundosJogados, 0)
  const conquistas = jogos.reduce((soma, j) => soma + (j.conquistas?.feitas ?? 0), 0)
  const horas = Math.floor(segundos / 3600)
  const [favorito] = jogados

  const numeros: [LucideIcon, number, string][] = [
    [Clock, horas, horas === 1 ? 'hora jogada' : 'horas jogadas'],
    [Gamepad2, jogos.length, jogos.length === 1 ? 'jogo' : 'jogos'],
    [Trophy, conquistas, conquistas === 1 ? 'conquista' : 'conquistas'],
    [Gem, completos.length, completos.length === 1 ? 'jogo 100%' : 'jogos 100%']
  ]

  return (
    <>
      <header className="destaque perfil">
        {favorito && <Arte key={favorito.id} jogo={favorito} />}
        <Avatar conta={conta} />
        <div>
          <h1>{nome}</h1>
          <p>Conta da Steam</p>
        </div>
        <button type="button" className="secundario" onClick={() => void window.kymera.sair()}>
          Sair
        </button>
      </header>
      <ul className="numeros">
        {numeros.map(([Icone, valor, texto]) => (
          <li key={texto}>
            <Icone aria-hidden size={26} strokeWidth={1.75} />
            <span>
              <strong>{valor.toLocaleString('pt-BR')}</strong> {texto}
            </span>
          </li>
        ))}
      </ul>
      {conta.jogosPrivados && (
        <p className="nota">
          A Steam não mostrou os jogos da sua conta. Na Steam, abra Editar perfil, Privacidade, e
          deixe “Detalhes dos jogos” como Público. Depois, use “Importar jogos” na biblioteca.
        </p>
      )}
      <Fileira
        titulo="Mais jogados"
        jogos={jogados}
        mais={{ nome: 'Ver todos', abrir: () => abrirBiblioteca('todos', 'tempo') }}
        aoAbrir={aoAbrir}
        aoFalhar={aoFalhar}
      />
      <Fileira
        titulo="100% completos"
        jogos={completos}
        mais={{ nome: 'Ver completos', abrir: () => abrirBiblioteca('completos') }}
        aoAbrir={aoAbrir}
        aoFalhar={aoFalhar}
      />
    </>
  )
}
