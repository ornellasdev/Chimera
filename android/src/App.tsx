import { House, LibraryBig, Server, UserRound, Users, X, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PREFIXO_RETRO, type NovidadesNaTela } from '@app/compartilhado/api'
import { JogosEmComum } from '@app/renderer/src/componentes/JogosEmComum'
import { ListaDePartidas, ProvedorDePartidas } from '@app/renderer/src/componentes/Partidas'
import { ProvedorDoMiniPerfil } from '@app/renderer/src/componentes/MiniPerfil'
import { ProvedorDeProtecao } from '@app/renderer/src/componentes/Protecao'
import { ContextoDoPerfilDoAmigo, usePublicarPerfil } from '@app/renderer/src/perfilDoAmigo'
import { useAmigos } from '@app/renderer/src/useAmigos'
import { useColecao } from '@app/renderer/src/colecao'
import { ProvedorDaAtualizacao, useJanelaDaAtualizacao } from '@app/renderer/src/atualizar'
import { useAtualizacao } from '@app/renderer/src/useAtualizacao'
import { ContextoDaPessoa, pessoaDaConta, useConta } from '@app/renderer/src/useConta'
import { limparRascunhos } from '@app/renderer/src/componentes/Conversa'
import { useConversas } from '@app/renderer/src/useConversas'
import type { JogoDeFora } from '@app/renderer/src/componentes/jogo/ForaDaBiblioteca'
import { ContextoDosAlertas, useAlertasDaConta } from '@app/renderer/src/usePagina'
import { useJogos } from '@app/renderer/src/useJogos'
import { useRetro } from '@app/renderer/src/useRetro'
import { DialogoDoJogo } from '@app/renderer/src/componentes/RetroAchievements'
import { ContextoDosServidores, useServidores } from '@app/renderer/src/useServidores'
import { tocarPedido } from '@app/renderer/src/voz/sons'
import { ProvedorDaVoz, useVoz } from '@app/renderer/src/voz/contexto'
import type { SalaAberta } from '@app/renderer/src/voz/chamada'
import { PainelDeAdministracao } from '@app/renderer/src/componentes/PainelDeAdministracao'
import { Carregando } from '@app/renderer/src/componentes/Carregando'
import { ChamadaRecebida, PainelDeVoz } from '@app/renderer/src/componentes/Voz'
import { Entrada } from '@app/renderer/src/telas/Entrada'
import { Novas } from '@app/renderer/src/componentes/ListaAmigos'
import { DialogoAdicionarServidor } from '@app/renderer/src/componentes/AdicionarServidor'
import { novasDoServidor } from '@app/renderer/src/componentes/Servidores'
import { Cabecalho } from './Cabecalho'
import { celular } from './motor/celular'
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
import { Inicio } from './telas/Inicio'
import { Jogo } from './telas/Jogo'
import { Perfil } from './telas/Perfil'
import { PerfilDoAmigo } from './telas/PerfilDoAmigo'
import { Saves } from './telas/Saves'
import { Janelinha, janelinhaDoAndroid } from './Janelinha'
import { useTelaInteira } from './telaInteira'
import { TransmitirTela } from './TransmitirTela'
import { Servidor, Servidores } from './telas/Servidores'
import { t } from '@app/compartilhado/idioma'

const ABAS: { id: Tela; nome: string; icone: LucideIcon }[] = [
  { id: 'inicio', nome: t('Início'), icone: House },
  { id: 'biblioteca', nome: t('Biblioteca'), icone: LibraryBig },
  { id: 'servidores', nome: t('Servidores'), icone: Server },
  { id: 'amigos', nome: t('Amigos'), icone: Users },
  { id: 'perfil', nome: t('Perfil'), icone: UserRound }
]

const AVISO_MS = 6000
/** Tempo para saber se quem ligou ainda espera, depois de a pessoa atender pela notificação. */
const ATENDER_MS = 10_000

interface Props {
  motor: Motor
  aoOuvirFalhas: (ouvir: (erro: string) => void) => () => void
  aoOuvirJuntar: (ouvir: () => void) => () => void
  /** A pessoa tocou na notificação de uma mensagem ou de uma ligação. */
  aoOuvirConversa: (ouvir: (amigo: string, atender: boolean) => void) => () => void
  /** A pessoa tocou na notificação de um pedido de amizade. */
  aoOuvirAmigos: (ouvir: () => void) => () => void
}

export function App({ motor, aoOuvirFalhas, aoOuvirJuntar, aoOuvirConversa, aoOuvirAmigos }: Props) {
  const conta = useConta()
  useEffect(() => {
    limparRascunhos()
  }, [conta?.id])
  const jogos = useJogos()
  const colecao = useColecao(jogos)
  const retro = useRetro()?.jogos ?? null
  /** Id de um jogo do RetroAchievements, que nunca está na biblioteca do celular. */
  const [noRetro, setNoRetro] = useState<string | null>(null)
  const jogoDoRetro = retro?.find((j) => PREFIXO_RETRO + j.id === noRetro)
  const amigos = useAmigos()
  const conversas = useConversas()
  usePublicarPerfil({ conta, jogos, retro, colecao })
  const servidores = useServidores()
  const alertas = useAlertasDaConta(conta?.nome != null)
  const { lugar, voltar, irPara, abrirJogo, abrirJogoDeFora, abrirConversa, abrirPerfilDoAmigo, abrirServidor, abrirConfiguracoes, abrirSaves, abrirAdministracao, abrirPartidas, abrirComuns } = useNavegacao()
  const [nomeAdiado, setNomeAdiado] = useState(false)
  const atualizacao = useAtualizacao()
  const janela = useJanelaDaAtualizacao(atualizacao)
  const [novidades, setNovidades] = useState<NovidadesNaTela | null>(null)
  const [emTeatro, setEmTeatro] = useState(false)
  useTelaInteira(emTeatro)
  const [juntando, setJuntando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  /** Nome de quem acabou de pedir amizade. */
  const [pedido, setPedido] = useState<string | null>(null)
  /** O convite é o do link que abriu o Kymera, se houve um. Ele espera a pessoa entrar na conta. */
  const [adicionando, setAdicionando] = useState<{ convite: string | null } | null>(null)
  /** Amigo que ligou, até a chamada dele chegar do servidor. */
  const [atendendo, setAtendendo] = useState<string | null>(null)

  useEffect(() => aoOuvirFalhas(setErro), [aoOuvirFalhas])
  useEffect(
    () =>
      aoOuvirConversa((amigo, atender) => {
        abrirConversa(amigo)
        if (atender) setAtendendo(amigo)
      }),
    [aoOuvirConversa, abrirConversa]
  )
  useEffect(() => aoOuvirAmigos(() => irPara('amigos')), [aoOuvirAmigos])
  useEffect(
    () =>
      motor.aoReceberPedido((nome) => {
        setPedido(nome)
        tocarPedido()
      }),
    [motor]
  )
  useEffect(() => {
    if (pedido === null) return
    const prazo = setTimeout(() => setPedido(null), AVISO_MS)
    return () => clearTimeout(prazo)
  }, [pedido])
  useEffect(() => aoOuvirJuntar(() => setJuntando(true)), [aoOuvirJuntar])
  useEffect(() => {
    const pegar = () => void motor.pegarConvite().then((convite) => convite && setAdicionando({ convite }))
    pegar()
    return motor.aoReceberConvite(pegar)
  }, [motor])
  const fora = conta !== null && conta.nome === null
  // Quem entrar depois começa pelo início, sem nada do que estava aberto.
  useEffect(() => {
    if (!fora) return
    irPara('inicio')
    setAtendendo(null)
    setPedido(null)
    setNomeAdiado(false)
    setJuntando(false)
  }, [fora])
  useEffect(() => {
    // Na tela de login, o erro fica até a próxima tentativa.
    if (!erro || fora) return
    const prazo = setTimeout(() => setErro(null), AVISO_MS)
    return () => clearTimeout(prazo)
  }, [erro, fora])

  useEffect(() => {
    void motor.verNovidades().then((n) => n.mostrar && setNovidades(n))
  }, [motor])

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
    janela.aberta && (
      <DialogoAtualizacao noCelular atualizacao={atualizacao} aoFechar={janela.fechar} />
    )
  )

  const aviso = erro && (
    <div className="aviso" role="alert">
      <p>{erro}</p>
      <button type="button" className="icone" aria-label={t('Fechar aviso')} onClick={() => setErro(null)}>
        <X aria-hidden size={20} />
      </button>
    </div>
  )

  // A leitura do que está guardado leva poucos milissegundos.
  if (!conta || !jogos) return null
  if (conta.nome === null) {
    return (
      <>
        <Entrada conta={conta} erro={erro} />
        {versoes}
      </>
    )
  }

  const { tela, aberto } = lugar
  const novas: Partial<Record<Tela, number>> = {
    amigos: conversas.reduce((soma, c) => soma + c.novas, 0),
    servidores: servidores.reduce((soma, s) => soma + novasDoServidor(s), 0)
  }
  /** As mensagens usam a tela toda, para sobrar espaço acima do teclado. */
  const lendo = aberto?.tipo === 'conversa' || (aberto?.tipo === 'servidor' && typeof aberto.canal === 'number')
  const aba = tela === 'conquistas' ? 'perfil' : tela
  const jogo = aberto?.tipo === 'jogo' ? jogos.find((j) => j.id === aberto.id) : undefined
  /** Um jogo da loja, que abre a página da biblioteca se a pessoa já o tiver. */
  const abrirDaLoja = (deFora: JogoDeFora) => {
    const id = `steam:${deFora.appId}`
    if (jogos.some((j) => j.id === id)) abrirJogo(id)
    else abrirJogoDeFora(deFora)
  }
  const abrir = (id: string) => (id.startsWith(PREFIXO_RETRO) ? setNoRetro(id) : abrirJogo(id))
  const comum = { jogos, aoAbrir: abrir, aoFalhar: setErro }
  const atualizar = async () => {
    const resultado = await motor.atualizar()
    if (!resultado.ok) setErro(resultado.erro)
  }

  const abrirSala = ({ onde, servidor }: SalaAberta) => {
    if ('amigo' in onde) abrirConversa(onde.amigo)
    else if (servidor) abrirServidor(servidor, onde.canal)
  }

  return (
    <ContextoDosServidores value={{ servidores, abrirServidor }}>
    <ContextoDoPerfilDoAmigo value={abrirPerfilDoAmigo}>
    <ContextoDaPessoa value={pessoaDaConta(conta)}>
    <ContextoDosAlertas value={alertas}>
    <ProvedorDoMiniPerfil conta={conta} jogos={jogos} amigos={amigos}>
    <ProvedorDeProtecao entrou aoFalhar={setErro}>
    <ProvedorDaVoz
      aoFalhar={setErro}
      aoMudarSala={(sala) => motor.mudarSala(sala?.nome ?? null)}
      Transmitir={TransmitirTela}
      janelinhaDoSistema={janelinhaDoAndroid}
      mudouTeatro={setEmTeatro}
    >
    <ProvedorDaAtualizacao atualizacao={atualizacao} janela={janela} jogoAberto={false} aoFalhar={setErro}>
    <ProvedorDePartidas jogos={jogos} amigos={amigos?.amigos ?? []} aoFalhar={setErro}>
    <div className="app">
      {/* A tela continua montada embaixo do jogo aberto, para voltar ao mesmo ponto da lista. */}
      <main key={tela} hidden={aberto !== null}>
        {tela === 'inicio' && <Inicio {...comum} motor={motor} aoAbrirDaLoja={abrirDaLoja} aoAtualizar={atualizar} abrirBiblioteca={() => irPara('biblioteca')} />}
        {tela === 'biblioteca' && <Biblioteca {...comum} motor={motor} aoAbrirDaLoja={abrirDaLoja} aoAtualizar={atualizar} />}
        {tela === 'conquistas' && <Conquistas {...comum} retro={retro ?? []} colecao={colecao} aoVoltar={voltar} />}
        {tela === 'servidores' && <Servidores servidores={servidores} aoAbrir={abrirServidor} aoAdicionar={() => setAdicionando({ convite: null })} />}
        {tela === 'amigos' && <Amigos conversas={conversas} aoConversar={abrirConversa} abrirPartidas={abrirPartidas} abrirComuns={abrirComuns} aoFalhar={setErro} />}
        {tela === 'perfil' && (
          <Perfil
            {...comum}
            conta={conta}
            nome={conta.nome}
            retro={retro}
            colecao={colecao}
            abrirConfiguracoes={() => abrirConfiguracoes()}
            abrirConquistas={() => irPara('conquistas')}
            abrirSaves={abrirSaves}
          />
        )}
      </main>
      {jogo && (
        <main key={jogo.id}>
          <Jogo jogo={jogo} aoVoltar={voltar} aoFalhar={setErro} />
        </main>
      )}
      {aberto?.tipo === 'jogo-de-fora' && (
        <main key={aberto.appId}>
          <Jogo jogo={null} deFora={aberto} aoVoltar={voltar} aoFalhar={setErro} />
        </main>
      )}
      {aberto?.tipo === 'conversa' && (
        <main className="com-conversa">
          <Conversa motor={motor} id={aberto.amigo} conversas={conversas} aoVoltar={voltar} aoFalhar={setErro} />
        </main>
      )}
      {aberto?.tipo === 'perfil-do-amigo' && (
        <main key={`perfil ${aberto.amigo}`}>
          <PerfilDoAmigo id={aberto.amigo} aoConversar={() => abrirConversa(aberto.amigo)} aoVoltar={voltar} />
        </main>
      )}
      {aberto?.tipo === 'servidor' && (
        <main key={`${aberto.id} ${aberto.canal}`} className={lendo ? 'com-conversa' : undefined}>
          <Servidor
            servidor={servidores.find((s) => s.id === aberto.id)}
            amigos={amigos?.amigos.map((a) => a.id) ?? []}
            lugar={aberto.canal}
            aoAbrir={(canal) => abrirServidor(aberto.id, canal)}
            aoVoltar={voltar}
            aoFalhar={setErro}
          />
        </main>
      )}
      {aberto?.tipo === 'partidas' && (
        <main>
          <Cabecalho titulo={t('Partidas')} aoVoltar={voltar} />
          <ListaDePartidas semTitulo aoFalhar={setErro} />
        </main>
      )}
      {aberto?.tipo === 'comuns' && (
        <main>
          <Cabecalho titulo={t('Jogos em comum')} aoVoltar={voltar} />
          <JogosEmComum semTitulo pessoas={amigos?.amigos ?? null} amigos={amigos?.amigos.map((a) => a.id) ?? []} />
        </main>
      )}
      {aberto?.tipo === 'saves' && (
        <main>
          <Saves motor={motor} jogos={jogos} aoVoltar={voltar} aoFalhar={setErro} />
        </main>
      )}
      {aberto?.tipo === 'administracao' && conta.administra && (
        <main>
          <Cabecalho titulo={t('Administração')} aoVoltar={voltar} />
          <PainelDeAdministracao />
        </main>
      )}
      {aberto?.tipo === 'configuracoes' && (
        <main key={`configuracoes ${aberto.categoria}`}>
          <Configuracoes
            categoria={aberto.categoria}
            abrirCategoria={abrirConfiguracoes}
            motor={motor}
            conta={{ ...conta, nome: conta.nome }}
            atualizacao={atualizacao}
            abrirAtualizacao={janela.abrir}
            abrirNovidades={() => void motor.verNovidades().then(setNovidades)}
            abrirAdministracao={abrirAdministracao}
            aoVoltar={voltar}
            aoSair={() => irPara('inicio')}
            aoFalhar={setErro}
          />
        </main>
      )}
      <VozNoCelular atendendo={atendendo} aoTerminar={() => setAtendendo(null)} aoAbrir={abrirSala} aoFalhar={setErro} />
      <ChamadaRecebida aoAtender={abrirConversa} silencioso={async () => (await celular.verSilencioso()).silencioso} />
      {/* Nas conversas, o aviso cobriria o campo de escrever. */}
      {!lendo && <Carregando />}
      <nav className="abas-do-app" aria-label={t('Principal')} hidden={lendo}>
        {ABAS.map(({ id, nome, icone: Icone }) => (
          <button
            key={id}
            type="button"
            aria-current={aba === id ? 'page' : undefined}
            onClick={() => irPara(id)}
          >
            <span>
              <Icone aria-hidden size={24} strokeWidth={aba === id ? 2.4 : 1.9} />
              <Novas quantas={novas[id] ?? 0} pedidos={id === 'amigos' ? amigos?.recebidos.length : 0} />
            </span>
            {nome}
          </button>
        ))}
      </nav>
      {adicionando && (
        <DialogoAdicionarServidor
          // Um link novo troca o que estava aberto.
          key={adicionando.convite}
          convite={adicionando.convite}
          aoAbrir={abrirServidor}
          aoFechar={() => setAdicionando(null)}
        />
      )}
      {jogoDoRetro && <DialogoDoJogo jogo={jogoDoRetro} aoFalhar={setErro} aoFechar={() => setNoRetro(null)} />}
      {juntando && <DialogoJuntar aoFechar={() => setJuntando(false)} />}
      {conta.semNome && !nomeAdiado ? (
        <DialogoNome atual={conta.nome} aoFechar={() => setNomeAdiado(true)} />
      ) : (
        versoes
      )}
      {pedido !== null && !aviso && (
        <div className="aviso pedido-novo" role="status">
          <p>{t('{nome} quer ser seu amigo', { nome: pedido })}</p>
          <button
            type="button"
            onClick={() => {
              setPedido(null)
              irPara('amigos')
            }}
          >
            {t('Ver pedido')}
          </button>
        </div>
      )}
      {aviso}
      <Janelinha />
    </div>
    </ProvedorDePartidas>
    </ProvedorDaAtualizacao>
    </ProvedorDaVoz>
    </ProvedorDeProtecao>
    </ProvedorDoMiniPerfil>
    </ContextoDosAlertas>
    </ContextoDaPessoa>
    </ContextoDoPerfilDoAmigo>
    </ContextoDosServidores>
  )
}

interface PropsVoz {
  atendendo: string | null
  aoTerminar: () => void
  aoAbrir: (sala: SalaAberta) => void
  aoFalhar: (erro: string) => void
}

/** Os botões da chamada, acima das abas, e o que chega dela pela notificação. */
function VozNoCelular({ atendendo, aoTerminar, aoAbrir, aoFalhar }: PropsVoz) {
  const { chamada, chamadas, estado, atender } = useVoz()
  const quem = chamadas.find((c) => c.amigo === atendendo)?.pessoas.find((p) => p.id === atendendo)
  useEffect(() => {
    if (atendendo === null) return
    if (quem) {
      atender(quem.id, quem.nome)
      return aoTerminar()
    }
    const prazo = setTimeout(() => {
      aoTerminar()
      aoFalhar(t('A chamada já terminou.'))
    }, ATENDER_MS)
    return () => clearTimeout(prazo)
    // O resto muda a cada desenho da tela, e recomeçaria o prazo.
  }, [atendendo, quem?.id])
  useEffect(() => {
    const ouvinte = celular.addListener('sairDaChamada', () => void chamada.sair())
    return () => void ouvinte.then((o) => o.remove())
  }, [chamada])
  return estado.sala && <PainelDeVoz aoAbrir={aoAbrir} />
}
