import { Activity, Info, Layers, Mic, Monitor, Search, ShieldCheck, UserRound, UserRoundX } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { AtualizacaoNaTela, ContaNaTela, InfoApp, JogoNaTela } from '../../../compartilhado/api'
import { procurarCategorias, type Categoria, type GrupoDeCategorias } from '../categorias'
import { SOBRE_O_ALPHA } from '../componentes/Alpha'
import { Aparelhos } from '../componentes/Aparelhos'
import { Avatar } from '../componentes/Avatar'
import { Dialogo } from '../componentes/Dialogo'
import { DialogoNome } from '../componentes/Entrar'
import { FormasDeEntrar, SeusDados } from '../componentes/MinhaConta'
import { AjustesDeProtecao } from '../componentes/Protecao'
import { AjustarSons } from '../componentes/Sons'
import { useAmigos } from '../useAmigos'
import { EXPLICACAO_DO_IP, useIpOculto } from '../voz/ip'
import { AjustesDoOverlay } from './AjustesDoOverlay'

const NOMES = { windows: 'Windows', linux: 'Linux', outro: 'Outro' } as const

export const SITUACAO: Record<AtualizacaoNaTela['estado'], string> = {
  indisponivel: 'Esta cópia não se atualiza sozinha.',
  parada: 'Ainda não verificado.',
  procurando: 'Procurando…',
  'em-dia': 'Você tem a versão mais recente.',
  disponivel: 'Há uma versão nova.',
  baixando: 'Baixando a versão nova…',
  pronta: 'A versão nova está pronta para instalar.',
  instalando: 'Instalando…'
}

type Id = 'conta' | 'privacidade' | 'bloqueios' | 'atividade' | 'voz' | 'overlay' | 'linux' | 'sobre'
type ContaAberta = ContaNaTela & { nome: string }

const DA_CONTA: Categoria<Id>[] = [
  { id: 'conta', nome: 'Conta', icone: UserRound, partes: ['Informações da conta', 'Formas de entrar', 'Apagar a conta'], palavras: 'nome login e-mail steam google epic' },
  { id: 'privacidade', nome: 'Dados e privacidade', icone: ShieldCheck, partes: ['Privacidade nas chamadas', 'Seus dados'], palavras: 'ocultar ip' },
  { id: 'bloqueios', nome: 'Bloqueios e denúncias', icone: UserRoundX, partes: [], palavras: 'pessoas bloqueadas desbloquear denunciar' },
  { id: 'atividade', nome: 'Atividade', icone: Activity, partes: ['Spotify'], palavras: 'música amigos' }
]
const VOZ: Categoria<Id> = { id: 'voz', nome: 'Voz e vídeo', icone: Mic, partes: ['Microfone, som e câmera', 'Sons da chamada'], palavras: 'volume efeitos avisos' }
const OVERLAY: Categoria<Id> = { id: 'overlay', nome: 'Overlay', icone: Layers, partes: [], palavras: 'fps mangohud atalho opacidade jogo' }
const LINUX: Categoria<Id> = { id: 'linux', nome: 'Jogos no Linux', icone: Monitor, partes: [], palavras: 'wine umu proton desempenho gamemode' }
const SOBRE: Categoria<Id> = { id: 'sobre', nome: 'Sobre e atualizações', icone: Info, partes: [], palavras: 'versão novidades histórico alpha sistema' }

interface Props {
  atualizacao: AtualizacaoNaTela
  abrirAtualizacao: () => void
  abrirNovidades: () => void
  abrirPerfil: () => void
  conta: ContaNaTela | null
  jogos: JogoNaTela[]
  aoFalhar: (erro: string) => void
}

export function Configuracoes(props: Props) {
  const { atualizacao, abrirPerfil, jogos, aoFalhar } = props
  const conta: ContaAberta | null = props.conta && props.conta.nome !== null ? { ...props.conta, nome: props.conta.nome } : null
  const [info, setInfo] = useState<InfoApp | null>(null)
  const [aberta, setAberta] = useState<Id>(conta ? 'conta' : 'sobre')
  const [busca, setBusca] = useState('')
  /** A parte escolhida na lista, que a tela mostra assim que a categoria abre. */
  const [parte, setParte] = useState<{ titulo: string } | null>(null)
  const conteudo = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void window.kymera.infoApp().then(setInfo)
  }, [])
  useEffect(() => {
    const titulos = [...(conteudo.current?.querySelectorAll('h2') ?? [])]
    const alvo = parte && titulos.find((h) => h.textContent === parte.titulo)
    if (alvo) alvo.scrollIntoView({ block: 'start' })
    else conteudo.current?.closest('main')?.scrollTo({ top: 0 })
  }, [aberta, parte])

  const grupos: GrupoDeCategorias<Id>[] = [
    { nome: 'Sua conta', categorias: conta ? DA_CONTA : [] },
    { nome: 'Aplicativo', categorias: [...(conta ? [VOZ] : []), OVERLAY, ...(info?.linux ? [LINUX] : [])] },
    { nome: 'Kymera', categorias: [{ ...SOBRE, aviso: temVersaoNova(atualizacao) ? 'Nova' : undefined }] }
  ]
  const achados = procurarCategorias(grupos, busca)
  const abrir = (id: Id, titulo?: string) => {
    setAberta(id)
    setParte(titulo ? { titulo } : null)
  }

  return (
    <div className="configuracoes">
      <nav aria-label="Categorias das configurações">
        {conta && (
          <button type="button" className="quem" onClick={abrirPerfil}>
            <Avatar conta={conta} />
            <span>
              <strong>{conta.nome}</strong>
              <small>Ver perfil</small>
            </span>
          </button>
        )}
        <label className="busca">
          <Search aria-hidden size={18} />
          <input type="search" aria-label="Procurar nas configurações" placeholder="Procurar" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        {achados.map(({ nome: grupo, categorias }) => (
          <section key={grupo} aria-label={grupo}>
            <h3>{grupo}</h3>
            {categorias.map(({ id, nome, icone: Icone, partes, aviso }) => (
              <div key={id}>
                <button type="button" aria-current={aberta === id ? 'true' : undefined} onClick={() => abrir(id)}>
                  <Icone aria-hidden size={20} />
                  {nome}
                  {aviso && <em>{aviso}</em>}
                </button>
                {partes.length > 1 && (aberta === id || busca.trim() !== '') && (
                  <ul>
                    {partes.map((titulo) => (
                      <li key={titulo}>
                        <button type="button" onClick={() => abrir(id, titulo)}>
                          {titulo}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </section>
        ))}
        {achados.length === 0 && <p role="status">Nada encontrado.</p>}
      </nav>
      <div ref={conteudo}>
        {aberta === 'overlay' ? (
          <AjustesDoOverlay jogos={jogos} aoFalhar={aoFalhar} />
        ) : (
          <div className="categoria">
            <h1>{grupos.flatMap((g) => g.categorias).find((c) => c.id === aberta)?.nome}</h1>
            {conta && aberta === 'conta' && <Conta conta={conta} aoFalhar={aoFalhar} />}
            {conta && aberta === 'privacidade' && <Privacidade />}
            {conta && aberta === 'bloqueios' && <AjustesDeProtecao />}
            {conta && aberta === 'atividade' && <Atividade aoFalhar={aoFalhar} />}
            {conta && aberta === 'voz' && (
              <>
                <Parte titulo="Microfone, som e câmera">
                  <Aparelhos />
                </Parte>
                <Parte titulo="Sons da chamada">
                  <AjustarSons />
                </Parte>
              </>
            )}
            {info?.linux && aberta === 'linux' && (
              <>
                <Linha titulo="Jogos de Windows">
                  <span>{info.linux.jogosDeWindows ?? 'Instale o umu-launcher ou o Wine'}</span>
                </Linha>
                <Linha titulo="Modo de desempenho">
                  <span>{info.linux.modoDesempenho ? 'Ligado durante o jogo' : 'Não disponível'}</span>
                </Linha>
              </>
            )}
            {aberta === 'sobre' && <Sobre {...props} info={info} />}
          </div>
        )}
      </div>
    </div>
  )
}

const temVersaoNova = ({ estado }: AtualizacaoNaTela) => estado === 'disponivel' || estado === 'baixando' || estado === 'pronta'

function Parte({ titulo, children }: { titulo: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{titulo}</h2>
      {children}
    </section>
  )
}

/** O nome do ajuste à esquerda, e o valor ou o botão à direita. */
function Linha({ titulo, detalhe, children }: { titulo: string; detalhe?: string; children: ReactNode }) {
  return (
    <div className="ajuste">
      <div>
        <strong>{titulo}</strong>
        {detalhe && <small>{detalhe}</small>}
      </div>
      {children}
    </div>
  )
}

interface PropsDaChave {
  titulo: string
  detalhe: string
  ligada: boolean
  desligada?: boolean
  aoMudar: (ligada: boolean) => void
}

function LinhaComChave({ titulo, detalhe, ligada, desligada, aoMudar }: PropsDaChave) {
  return (
    <label className="ajuste">
      <span>
        <strong>{titulo}</strong>
        <small>{detalhe}</small>
      </span>
      <input type="checkbox" role="switch" checked={ligada} disabled={desligada} onChange={(e) => aoMudar(e.target.checked)} />
    </label>
  )
}

function Conta({ conta, aoFalhar }: { conta: ContaAberta; aoFalhar: (erro: string) => void }) {
  const [dialogo, setDialogo] = useState<'nome' | 'apagar' | null>(null)
  const fechar = () => setDialogo(null)
  return (
    <>
      <Parte titulo="Informações da conta">
        <Linha titulo="Nome">
          <span>{conta.nome}</span>
          <button type="button" className="secundario" onClick={() => setDialogo('nome')}>
            Mudar nome
          </button>
        </Linha>
      </Parte>
      <Parte titulo="Formas de entrar">
        <FormasDeEntrar conta={conta} aoFalhar={aoFalhar} />
      </Parte>
      <Parte titulo="Apagar a conta">
        <Linha titulo="Apagar minha conta" detalhe="Remove seus dados do servidor do Kymera. Não dá para desfazer.">
          <button type="button" className="secundario" aria-label="Apagar minha conta" onClick={() => setDialogo('apagar')}>
            Apagar
          </button>
        </Linha>
      </Parte>
      {dialogo === 'nome' && <DialogoNome atual={conta.nome} aoFechar={fechar} />}
      {dialogo === 'apagar' && (
        <Dialogo
          titulo="Apagar minha conta?"
          confirmar="Apagar e sair"
          perigo
          aoConfirmar={() => window.kymera.apagarDadosDeAmigos()}
          aoFechar={fechar}
        >
          <p>
            Seu perfil, suas formas de entrar, seus amigos, pedidos e código são apagados do servidor, e você sai
            da conta. Não dá para desfazer. Os jogos e as horas deste computador continuam aqui.
          </p>
        </Dialogo>
      )}
    </>
  )
}

function Privacidade() {
  const [ocultar, setOcultar] = useIpOculto()
  return (
    <>
      <Parte titulo="Privacidade nas chamadas">
        <LinhaComChave titulo="Ocultar meu IP" detalhe={EXPLICACAO_DO_IP} ligada={ocultar} aoMudar={setOcultar} />
      </Parte>
      <Parte titulo="Seus dados">
        <SeusDados />
      </Parte>
    </>
  )
}

function Atividade({ aoFalhar }: { aoFalhar: (erro: string) => void }) {
  const musica = useAmigos()?.musica
  const mostrar = async (ligada: boolean) => {
    const resultado = await window.kymera.mostrarMusica(ligada)
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  return (
    <Parte titulo="Spotify">
      <LinhaComChave
        titulo="Mostrar a música que estou ouvindo"
        detalhe={
          musica?.mostrar && musica.escondida
            ? 'Você está invisível, então seus amigos não veem a música.'
            : 'Seus amigos veem o nome da música e o artista enquanto ela toca no aplicativo do Spotify deste computador. Não precisa entrar na sua conta do Spotify.'
        }
        ligada={musica?.mostrar ?? false}
        desligada={!musica}
        aoMudar={(ligada) => void mostrar(ligada)}
      />
    </Parte>
  )
}

function Sobre({ atualizacao, abrirAtualizacao, abrirNovidades, aoFalhar, info }: Props & { info: InfoApp | null }) {
  const { estado } = atualizacao
  const procurar = async () => {
    const resultado = await window.kymera.procurarAtualizacao()
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  return (
    <>
      <Linha titulo="Versão" detalhe={SOBRE_O_ALPHA}>
        <span>
          <span data-testid="versao">{info?.versao ?? '…'}</span> Alpha
        </span>
      </Linha>
      <Linha titulo="Atualizações" detalhe={SITUACAO[estado]}>
        {temVersaoNova(atualizacao) ? (
          <button type="button" className="principal" onClick={abrirAtualizacao}>
            Ver atualização
          </button>
        ) : (
          estado !== 'indisponivel' && (
            <button
              type="button"
              className="secundario"
              disabled={estado === 'procurando' || estado === 'instalando'}
              onClick={procurar}
            >
              Procurar atualizações
            </button>
          )
        )}
      </Linha>
      <Linha titulo="O que mudou" detalhe="As novidades desta versão e das anteriores.">
        <button type="button" className="secundario" onClick={abrirNovidades}>
          Novidades e histórico
        </button>
      </Linha>
      <Linha titulo="Sistema">
        <span>{info ? NOMES[info.sistema] : '…'}</span>
      </Linha>
    </>
  )
}
