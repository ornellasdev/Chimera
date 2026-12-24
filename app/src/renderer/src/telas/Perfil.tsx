import {
  ArrowRight,
  Clock,
  Gamepad2,
  Gem,
  LogIn,
  Pencil,
  Trophy,
  UserPlus,
  UserRound,
  type LucideIcon
} from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import type { AmigosNaTela, ContaNaTela, JogoNaTela } from '../../../compartilhado/api'
import { vitrine, type ConquistaComJogo } from '../colecao'
import { AdicionarAmigo } from '../componentes/AdicionarAmigo'
import { Avatar } from '../componentes/Avatar'
import { BordaNivel } from '../componentes/BordaNivel'
import { CartaoJogo } from '../componentes/CartaoJogo'
import { ListaVitrine, TodasAsConquistas } from '../componentes/Conquistas'
import { EditarPerfil } from '../componentes/EditarPerfil'
import { Fileira } from '../componentes/Fileira'
import { Arte } from '../componentes/Imagens'
import { ListaAtividade } from '../componentes/ListaAtividade'
import { IconeLoja } from '../componentes/Loja'
import { Progresso } from '../componentes/Progresso'
import { ListaAmigos } from '../componentes/ListaAmigos'
import { Vazio } from '../componentes/Vazio'
import { NOMES_DAS_LOJAS } from '../formato'
import { estaCompleto, jogadosRecentemente, maisJogados } from '../jogos'
import { calcularNivel, coresDaFaixa, faixaDoNivel, raioInterno, REGRA_DO_NIVEL, type Nivel } from '../nivel'
import { useGuardado } from '../useGuardado'

interface Props {
  conta: ContaNaTela
  jogos: JogoNaTela[]
  colecao: ConquistaComJogo[]
  amigos: AmigosNaTela | null
  aba: AbaDoPerfil
  aoMudarAba: (aba: AbaDoPerfil) => void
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

const ABAS = [
  { id: 'geral', nome: 'Visão geral' },
  { id: 'jogos', nome: 'Jogos' },
  { id: 'conquistas', nome: 'Conquistas' },
  { id: 'atividade', nome: 'Atividade' },
  { id: 'amigos', nome: 'Amigos' }
] as const

export type AbaDoPerfil = (typeof ABAS)[number]['id']

function PerfilConectado(props: Props & { nome: string }) {
  const { conta, nome, jogos, colecao, amigos, aba, aoMudarAba: setAba, aoAbrir, aoFalhar } = props
  const [adicionando, setAdicionando] = useState(false)
  const [editando, setEditando] = useState(false)
  const [fundo, setFundo] = useGuardado('perfil-fundo')
  const jogados = maisJogados(jogos)
  const capa = jogos.find((j) => j.id === fundo) ?? jogados[0]
  const nivel = calcularNivel(jogos)
  const faixa = faixaDoNivel(nivel.numero)
  const comum = { aoAbrir, aoFalhar }

  return (
    <>
      <header className="destaque perfil" style={coresDaFaixa(faixa)}>
        {capa && <Arte key={capa.id} jogo={capa} />}
        <span className="foto-perfil" style={{ '--folga': 1 / raioInterno(faixa) } as CSSProperties}>
          <BordaNivel faixa={faixa} traco={1.6} />
          <Avatar conta={conta} />
        </span>
        <div>
          <h1>{nome}</h1>
          <Situacao jogos={jogos} />
          <Lojas jogos={jogos} />
        </div>
        {jogados.length > 0 && (
          <button type="button" className="secundario" onClick={() => setEditando(true)}>
            <Pencil aria-hidden size={18} />
            Editar perfil
          </button>
        )}
      </header>
      <Numeros jogos={jogos} nivel={nivel} />
      {conta.jogosPrivados && (
        <p className="nota">
          A Steam não mostrou os jogos da sua conta. Na Steam, abra Editar perfil, Privacidade, e
          deixe “Detalhes dos jogos” como Público. Depois, use “Importar jogos” na biblioteca.
        </p>
      )}
      <nav className="abas" aria-label="Perfil">
        {ABAS.map(({ id, nome }) => (
          <button
            key={id}
            type="button"
            aria-current={aba === id ? 'page' : undefined}
            onClick={() => setAba(id)}
          >
            {nome}
          </button>
        ))}
      </nav>
      {aba === 'geral' && (
        <div className="geral">
          <Fileira
            titulo="Mais jogados"
            jogos={jogados}
            colunas={3}
            mais={{ nome: 'Ver todos', abrir: () => setAba('jogos') }}
            {...comum}
          />
          <section className="fileira" aria-label="Vitrine de conquistas">
            <header>
              <h2>Vitrine de conquistas</h2>
              {colecao.length > 0 && (
                <button type="button" className="mais" onClick={() => setAba('conquistas')}>
                  Ver todas
                  <ArrowRight aria-hidden size={16} />
                </button>
              )}
            </header>
            {colecao.length > 0 ? (
              <ListaVitrine conquistas={vitrine(colecao).slice(0, 3)} aoAbrir={aoAbrir} />
            ) : (
              <p className="nota">Suas conquistas mais raras aparecem aqui assim que a Steam responder.</p>
            )}
          </section>
        </div>
      )}
      {aba === 'jogos' && (
        <ul className="grade todos">
          {jogados.map((jogo) => (
            <CartaoJogo key={jogo.id} jogo={jogo} {...comum} />
          ))}
        </ul>
      )}
      {aba === 'conquistas' && <TodasAsConquistas conquistas={colecao} aoAbrir={aoAbrir} />}
      {aba === 'atividade' && <ListaAtividade jogos={jogos} colecao={colecao} aoAbrir={aoAbrir} />}
      {aba === 'amigos' && amigos && (
        <div className="aba-amigos">
          <button type="button" className="secundario" onClick={() => setAdicionando(true)}>
            <UserPlus aria-hidden size={18} />
            Adicionar amigo
          </button>
          <ListaAmigos amigos={amigos} aoFalhar={aoFalhar} />
        </div>
      )}
      {adicionando && amigos && (
        <AdicionarAmigo codigo={amigos.codigo} aoFechar={() => setAdicionando(false)} />
      )}
      {editando && (
        <EditarPerfil
          jogos={jogados}
          atual={fundo}
          aoEscolher={setFundo}
          aoFechar={() => setEditando(false)}
        />
      )}
    </>
  )
}

/** Jogo aberto agora ou, sem um, o último. */
function Situacao({ jogos }: { jogos: JogoNaTela[] }) {
  const aberto = jogos.find((j) => j.rodando)
  const [ultimo] = jogadosRecentemente(jogos)
  const jogo = aberto ?? ultimo
  if (!jogo) return null
  return (
    <p className={aberto ? 'situacao jogando' : 'situacao'}>
      <Gamepad2 aria-hidden size={22} />
      {aberto ? 'Jogando' : 'Jogou por último'} {jogo.nome}
    </p>
  )
}

function Lojas({ jogos }: { jogos: JogoNaTela[] }) {
  const lojas = (['steam', 'epic', 'gog'] as const).filter((o) => jogos.some((j) => j.origem === o))
  return (
    <ul className="lojas">
      {lojas.map((origem) => (
        <li key={origem} title={NOMES_DAS_LOJAS[origem]}>
          <IconeLoja origem={origem} size={24} />
          <span className="so-leitor">{NOMES_DAS_LOJAS[origem]}</span>
        </li>
      ))}
    </ul>
  )
}

function Numeros({ jogos, nivel }: { jogos: JogoNaTela[]; nivel: Nivel }) {
  const { numero, feito, meta } = nivel
  const faixa = faixaDoNivel(numero)
  const horas = Math.floor(jogos.reduce((soma, j) => soma + j.segundosJogados, 0) / 3600)
  const conquistas = jogos.reduce((soma, j) => soma + (j.conquistas?.feitas ?? 0), 0)
  const platinas = jogos.filter(estaCompleto).length
  const numeros: [string, LucideIcon, number, string][] = [
    ['horas', Clock, horas, horas === 1 ? 'Hora jogada' : 'Horas jogadas'],
    ['jogos', Gamepad2, jogos.length, jogos.length === 1 ? 'Jogo' : 'Jogos'],
    ['conquistas-ganhas', Trophy, conquistas, conquistas === 1 ? 'Conquista' : 'Conquistas'],
    ['platinas', Gem, platinas, platinas === 1 ? 'Platina' : 'Platinas']
  ]
  return (
    <ul className="numeros">
      <li className="nivel" title={REGRA_DO_NIVEL} style={coresDaFaixa(faixa)}>
        <span className="selo-nivel" aria-hidden>
          <BordaNivel faixa={faixa} traco={4} />
          <b className={numero > 99 ? 'longo' : undefined}>{numero}</b>
        </span>
        <div>
          <p>
            <strong>Nível {numero}</strong>
            <span>
              {feito.toLocaleString('pt-BR')} / {meta.toLocaleString('pt-BR')} XP
            </span>
          </p>
          <Progresso feitas={feito} total={meta} />
        </div>
      </li>
      {numeros.map(([id, Icone, valor, texto]) => (
        <li key={id} className={id} title={id === 'platinas' ? 'Jogos com todas as conquistas' : undefined}>
          <Icone aria-hidden size={34} strokeWidth={1.75} />
          <span>
            <strong>{valor.toLocaleString('pt-BR')}</strong> {texto}
          </span>
        </li>
      ))}
    </ul>
  )
}
