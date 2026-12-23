import { LogIn, Trophy, UserRound } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { ENDERECO_AVATAR, type Conquistas, type ContaNaTela, type JogoNaTela } from '../../../compartilhado/api'
import { Vazio } from '../componentes/Vazio'
import { formatarTempo, iniciais } from '../formato'
import { ConquistasDoJogo } from './ConquistasDoJogo'

const MAIS_JOGADOS = 5

interface Props {
  conta: ContaNaTela
  jogos: JogoNaTela[]
  aoFalhar: (erro: string) => void
}

export function Perfil({ conta, jogos, aoFalhar }: Props) {
  const entrar = async () => {
    const resultado = await window.kymera.entrar()
    if (!resultado.ok) aoFalhar(resultado.erro)
  }

  if (conta.nome !== null) return <PerfilConectado conta={conta} nome={conta.nome} jogos={jogos} />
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

function PerfilConectado({ conta, nome, jogos }: { conta: ContaNaTela; nome: string; jogos: JogoNaTela[] }) {
  const [semAvatar, setSemAvatar] = useState(false)
  const [todos, setTodos] = useState(false)
  const [aberto, setAberto] = useState<string | null>(null)
  /** Jogo aberto por último e a rolagem de antes, para a pessoa voltar ao mesmo ponto da lista. */
  const saida = useRef<{ id: string; rolagem: number } | null>(null)
  const jogados = jogos
    .filter((j) => j.segundosJogados > 0)
    .sort((a, b) => b.segundosJogados - a.segundosJogados)
  const total = jogados.reduce((soma, j) => soma + j.segundosJogados, 0)
  const conquistas = jogos.reduce((soma, j) => soma + (j.conquistas?.feitas ?? 0), 0)

  useLayoutEffect(() => {
    const pagina = document.querySelector('main')
    if (!pagina || !saida.current) return
    pagina.scrollTop = aberto ? 0 : saida.current.rolagem
    if (!aberto) document.getElementById(saida.current.id)?.focus({ preventScroll: true })
  }, [aberto])

  const abrir = (id: string) => {
    saida.current = { id, rolagem: document.querySelector('main')?.scrollTop ?? 0 }
    setAberto(id)
  }

  const jogoAberto = jogos.find((j) => j.id === aberto)
  if (jogoAberto) return <ConquistasDoJogo jogo={jogoAberto} aoVoltar={() => setAberto(null)} />

  return (
    <>
      <header className="perfil">
        <div className="avatar" aria-hidden>
          {conta.temAvatar && !semAvatar ? (
            <img src={ENDERECO_AVATAR} alt="" onError={() => setSemAvatar(true)} />
          ) : (
            iniciais(nome)
          )}
        </div>
        <div>
          <h1>{nome}</h1>
          <p>
            {jogos.length === 1 ? '1 jogo' : `${jogos.length} jogos`}
            {total > 0 && ` · ${formatarTempo(total)} no total`}
            {conquistas > 0 &&
              ` · ${conquistas === 1 ? '1 conquista' : `${conquistas.toLocaleString('pt-BR')} conquistas`}`}
          </p>
        </div>
        <button type="button" className="secundario" onClick={() => void window.kymera.sair()}>
          Sair
        </button>
      </header>
      {conta.jogosPrivados && (
        <p className="nota">
          A Steam não mostrou os jogos da sua conta. Na Steam, abra Editar perfil, Privacidade, e
          deixe “Detalhes dos jogos” como Público. Depois, use “Importar jogos” na biblioteca.
        </p>
      )}
      {jogados.length > 0 && (
        <>
          <h2>Mais jogados</h2>
          <ol className="mais-jogados">
            {(todos ? jogados : jogados.slice(0, MAIS_JOGADOS)).map((j) => (
              <li key={j.id}>
                {j.conquistas ? (
                  <button
                    type="button"
                    id={j.id}
                    aria-label={`Ver conquistas de ${j.nome}`}
                    onClick={() => abrir(j.id)}
                  >
                    {j.nome}
                  </button>
                ) : (
                  <span>{j.nome}</span>
                )}
                {j.conquistas && <Progresso {...j.conquistas} />}
                <span>{formatarTempo(j.segundosJogados)}</span>
              </li>
            ))}
          </ol>
          {jogados.length > MAIS_JOGADOS && (
            <button
              type="button"
              className="secundario mostrar"
              aria-expanded={todos}
              onClick={() => setTodos(!todos)}
            >
              {todos ? 'Mostrar menos' : `Mostrar todos os ${jogados.length}`}
            </button>
          )}
        </>
      )}
    </>
  )
}

function Progresso({ feitas, total }: Conquistas) {
  return (
    <span className={feitas === total ? 'progresso completo' : 'progresso'} title="Conquistas">
      <Trophy aria-hidden size={14} />
      <span className="so-leitor">Conquistas: </span>
      {feitas.toLocaleString('pt-BR')} de {total.toLocaleString('pt-BR')}
    </span>
  )
}
