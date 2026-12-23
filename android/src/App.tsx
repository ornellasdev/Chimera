import { House, LibraryBig, Trophy, UserRound, Users, X, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { NovidadesNaTela } from '@app/compartilhado/api'
import { useColecao } from '@app/renderer/src/colecao'
import { useAtualizacao } from '@app/renderer/src/useAtualizacao'
import { useConta } from '@app/renderer/src/useConta'
import { useConversas } from '@app/renderer/src/useConversas'
import { useJogos } from '@app/renderer/src/useJogos'
import { Novas } from '@app/renderer/src/componentes/ListaAmigos'
import type { Motor } from './motor/motor'
import { useNavegacao, type Tela } from './navegacao'
import { DialogoNome } from '@app/renderer/src/componentes/Entrar'
import { DialogoAtualizacao, DialogoNovidades } from '@app/renderer/src/componentes/DialogosVersao'
import { DialogoJuntar } from '@app/renderer/src/componentes/MinhaConta'
import { Amigos } from './telas/Amigos'
import { Biblioteca } from './telas/Biblioteca'
import { Configuracoes } from './telas/Configuracoes'
import { Conquistas } from './telas/Conquistas'
import { Conversa } from './telas/Conversa'
import { Entrada } from './telas/Entrada'
import { Inicio } from './telas/Inicio'
import { Jogo } from './telas/Jogo'
import { Perfil } from './telas/Perfil'

const ABAS: { id: Tela; nome: string; icone: LucideIcon }[] = [
  { id: 'inicio', nome: 'Início', icone: House },
  { id: 'biblioteca', nome: 'Biblioteca', icone: LibraryBig },
  { id: 'conquistas', nome: 'Conquistas', icone: Trophy },
  { id: 'amigos', nome: 'Amigos', icone: Users },
  { id: 'perfil', nome: 'Perfil', icone: UserRound }
]

const AVISO_MS = 6000

interface Props {
  motor: Motor
  aoOuvirFalhas: (ouvir: (erro: string) => void) => void
  aoOuvirJuntar: (ouvir: () => void) => void
  /** A pessoa tocou na notificação de uma mensagem. */
  aoOuvirConversa: (ouvir: (amigo: string) => void) => void
}

export function App({ motor, aoOuvirFalhas, aoOuvirJuntar, aoOuvirConversa }: Props) {
  const conta = useConta()
  const jogos = useJogos()
  const colecao = useColecao(jogos)
  const conversas = useConversas()
  const { lugar, voltar, irPara, abrirJogo, abrirConversa, abrirConfiguracoes } = useNavegacao()
  const [nomeAdiado, setNomeAdiado] = useState(false)
  const atualizacao = useAtualizacao()
  const [novidades, setNovidades] = useState<NovidadesNaTela | null>(null)
  /** Aviso de versão que a pessoa deixou para depois. Quando o download termina, há um aviso novo. */
  const [adiado, setAdiado] = useState<string | null>(null)
  const [juntando, setJuntando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => aoOuvirFalhas(setErro), [aoOuvirFalhas])
  useEffect(() => aoOuvirConversa(abrirConversa), [aoOuvirConversa, abrirConversa])
  useEffect(() => aoOuvirJuntar(() => setJuntando(true)), [aoOuvirJuntar])
  useEffect(() => {
    if (!erro) return
    const prazo = setTimeout(() => setErro(null), AVISO_MS)
    return () => clearTimeout(prazo)
  }, [erro])

  useEffect(() => {
    void motor.verNovidades().then((n) => n.mostrar && setNovidades(n))
  }, [motor])

  const pronta = atualizacao?.estado === 'pronta' || atualizacao?.estado === 'instalando'
  const temVersao = pronta || atualizacao?.estado === 'disponivel' || atualizacao?.estado === 'baixando'
  const avisoDeVersao = temVersao ? `${pronta ? 'instalar' : 'baixar'} ${atualizacao.versao}` : null
  const versoes = novidades ? (
    <DialogoNovidades
      novidades={novidades}
      aoFechar={() => {
        setNovidades(null)
        void motor.novidadesVistas()
      }}
    />
  ) : (
    atualizacao &&
    avisoDeVersao &&
    avisoDeVersao !== adiado && (
      <DialogoAtualizacao noCelular atualizacao={atualizacao} aoFechar={() => setAdiado(avisoDeVersao)} />
    )
  )

  const aviso = erro && (
    <div className="aviso" role="alert">
      <p>{erro}</p>
      <button type="button" className="icone" aria-label="Fechar aviso" onClick={() => setErro(null)}>
        <X aria-hidden size={20} />
      </button>
    </div>
  )

  // A leitura do que está guardado leva poucos milissegundos.
  if (!conta || !jogos) return null
  if (conta.nome === null) {
    return (
      <>
        <Entrada conta={conta} aoFalhar={setErro} />
        {versoes}
        {aviso}
      </>
    )
  }

  const { tela, aberto } = lugar
  const novas = conversas.reduce((soma, c) => soma + c.novas, 0)
  const jogo = aberto?.tipo === 'jogo' ? jogos.find((j) => j.id === aberto.id) : undefined
  const comum = { jogos, aoAbrir: abrirJogo, aoFalhar: setErro }
  const atualizar = async () => {
    const resultado = await motor.atualizar()
    if (!resultado.ok) setErro(resultado.erro)
  }

  return (
    <div className="app">
      {/* A tela continua montada embaixo do jogo aberto, para voltar ao mesmo ponto da lista. */}
      <main key={tela} hidden={aberto !== null}>
        {tela === 'inicio' && <Inicio {...comum} motor={motor} aoAtualizar={atualizar} abrirBiblioteca={() => irPara('biblioteca')} />}
        {tela === 'biblioteca' && <Biblioteca {...comum} motor={motor} aoAtualizar={atualizar} />}
        {tela === 'conquistas' && <Conquistas {...comum} colecao={colecao} />}
        {tela === 'amigos' && <Amigos conversas={conversas} aoConversar={abrirConversa} aoFalhar={setErro} />}
        {tela === 'perfil' && (
          <Perfil
            {...comum}
            conta={conta}
            nome={conta.nome}
            avatar={motor.avatar}
            colecao={colecao}
            abrirConfiguracoes={abrirConfiguracoes}
            abrirConquistas={() => irPara('conquistas')}
          />
        )}
      </main>
      {jogo && (
        <main key={jogo.id}>
          <Jogo jogo={jogo} aoVoltar={voltar} aoFalhar={setErro} />
        </main>
      )}
      {aberto?.tipo === 'conversa' && (
        <main className="com-conversa">
          <Conversa motor={motor} id={aberto.amigo} conversas={conversas} aoVoltar={voltar} aoFalhar={setErro} />
        </main>
      )}
      {aberto?.tipo === 'configuracoes' && (
        <main>
          <Configuracoes
            motor={motor}
            conta={{ ...conta, nome: conta.nome }}
            atualizacao={atualizacao}
            abrirAtualizacao={() => setAdiado(null)}
            abrirNovidades={() => void motor.verNovidades().then(setNovidades)}
            aoVoltar={voltar}
            aoSair={() => irPara('inicio')}
            aoFalhar={setErro}
          />
        </main>
      )}
      {/* A conversa usa a tela toda, para sobrar espaço acima do teclado. */}
      <nav className="abas-do-app" aria-label="Principal" hidden={aberto?.tipo === 'conversa'}>
        {ABAS.map(({ id, nome, icone: Icone }) => (
          <button
            key={id}
            type="button"
            aria-current={tela === id ? 'page' : undefined}
            onClick={() => irPara(id)}
          >
            <span>
              <Icone aria-hidden size={24} strokeWidth={tela === id ? 2.4 : 1.9} />
              {id === 'amigos' && <Novas quantas={novas} />}
            </span>
            {nome}
          </button>
        ))}
      </nav>
      {juntando && <DialogoJuntar aoFechar={() => setJuntando(false)} />}
      {conta.semNome && !nomeAdiado ? (
        <DialogoNome atual={conta.nome} aoFechar={() => setNomeAdiado(true)} />
      ) : (
        versoes
      )}
      {aviso}
    </div>
  )
}
