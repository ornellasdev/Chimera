import { Activity, Info, Languages, Layers, Mic, Monitor, Search, ShieldCheck, UserRound, UserRoundX } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { PARTES_DO_PERFIL, type AtualizacaoNaTela, type ContaNaTela, type InfoApp, type JogoNaTela } from '../../../compartilhado/api'
import { procurarCategorias, type Categoria, type GrupoDeCategorias } from '../categorias'
import { SOBRE_O_ALPHA } from '../componentes/Alpha'
import { Aparelhos } from '../componentes/Aparelhos'
import { Avatar } from '../componentes/Avatar'
import { Dialogo } from '../componentes/Dialogo'
import { DialogoNome } from '../componentes/Entrar'
import { EscolherIdioma } from '../componentes/EscolherIdioma'
import { FormasDeEntrar, SeusDados } from '../componentes/MinhaConta'
import { AjustesDeProtecao } from '../componentes/Protecao'
import { AjustarSons } from '../componentes/Sons'
import { EXPLICACAO_DAS_PARTES, NOMES_DAS_PARTES, TITULO_DAS_PARTES, usePartesEscondidas } from '../perfilDoAmigo'
import { useAmigos } from '../useAmigos'
import { EXPLICACAO_DO_IP, useIpOculto } from '../voz/ip'
import { AjustesDoOverlay } from './AjustesDoOverlay'
import { t } from '../../../compartilhado/idioma'

const NOMES = { windows: 'Windows', linux: 'Linux', outro: t('Outro') } as const

export const SITUACAO: Record<AtualizacaoNaTela['estado'], string> = {
  indisponivel: t('Esta cópia não se atualiza sozinha.'),
  parada: t('Ainda não verificado.'),
  procurando: t('Procurando…'),
  'em-dia': t('Você tem a versão mais recente.'),
  disponivel: t('Há uma versão nova.'),
  baixando: t('Baixando a versão nova…'),
  pronta: t('A versão nova está pronta para instalar.'),
  instalando: t('Instalando…')
}

type Id = 'conta' | 'privacidade' | 'bloqueios' | 'atividade' | 'voz' | 'overlay' | 'idioma' | 'linux' | 'sobre'
type ContaAberta = ContaNaTela & { nome: string }

const DA_CONTA: Categoria<Id>[] = [
  { id: 'conta', nome: t('Conta'), icone: UserRound, partes: [t('Informações da conta'), t('Formas de entrar'), t('Apagar a conta')], palavras: t('nome login e-mail steam google epic') },
  { id: 'privacidade', nome: t('Dados e privacidade'), icone: ShieldCheck, partes: [t('Privacidade nas chamadas'), TITULO_DAS_PARTES, t('Seus dados')], palavras: t('ocultar ip esconder perfil') },
  { id: 'bloqueios', nome: t('Bloqueios e denúncias'), icone: UserRoundX, partes: [], palavras: t('pessoas bloqueadas desbloquear denunciar') },
  { id: 'atividade', nome: t('Atividade'), icone: Activity, partes: ['Spotify'], palavras: t('música amigos') }
]
const VOZ: Categoria<Id> = { id: 'voz', nome: t('Voz e vídeo'), icone: Mic, partes: [t('Microfone, som e câmera'), t('Sons do Kymera')], palavras: t('volume efeitos avisos chamada amizade') }
const OVERLAY: Categoria<Id> = { id: 'overlay', nome: 'Overlay', icone: Layers, partes: [], palavras: t('fps mangohud atalho opacidade jogo') }
/** Quem não entende o idioma em uso procura pelo nome do seu. */
const IDIOMA: Categoria<Id> = { id: 'idioma', nome: t('Idioma'), icone: Languages, partes: [], palavras: 'idioma língua português inglês language english portuguese' }
const LINUX: Categoria<Id> = { id: 'linux', nome: t('Jogos no Linux'), icone: Monitor, partes: [], palavras: t('wine umu proton desempenho gamemode') }
const SOBRE: Categoria<Id> = { id: 'sobre', nome: t('Sobre e atualizações'), icone: Info, partes: [], palavras: t('versão novidades histórico alpha sistema') }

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
    { nome: t('Sua conta'), categorias: conta ? DA_CONTA : [] },
    { nome: t('Aplicativo'), categorias: [...(conta ? [VOZ] : []), OVERLAY, IDIOMA, ...(info?.linux ? [LINUX] : [])] },
    { nome: 'Kymera', categorias: [{ ...SOBRE, aviso: temVersaoNova(atualizacao) ? t('Nova') : undefined }] }
  ]
  const achados = procurarCategorias(grupos, busca)
  const abrir = (id: Id, titulo?: string) => {
    setAberta(id)
    setParte(titulo ? { titulo } : null)
  }

  return (
    <div className="configuracoes">
      <nav aria-label={t('Categorias das configurações')}>
        {conta && (
          <button type="button" className="quem" onClick={abrirPerfil}>
            <Avatar conta={conta} />
            <span>
              <strong>{conta.nome}</strong>
              <small>{t('Ver perfil')}</small>
            </span>
          </button>
        )}
        <label className="busca">
          <Search aria-hidden size={18} />
          <input type="search" aria-label={t('Procurar nas configurações')} placeholder={t('Procurar|busca')} value={busca} onChange={(e) => setBusca(e.target.value)} />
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
        {achados.length === 0 && <p role="status">{t('Nada encontrado.')}</p>}
      </nav>
      <div ref={conteudo}>
        {aberta === 'overlay' ? (
          <AjustesDoOverlay jogos={jogos} aoFalhar={aoFalhar} />
        ) : (
          <div className="categoria">
            <h1>{grupos.flatMap((g) => g.categorias).find((c) => c.id === aberta)?.nome}</h1>
            {conta && aberta === 'conta' && <Conta conta={conta} aoFalhar={aoFalhar} />}
            {conta && aberta === 'privacidade' && <Privacidade aoFalhar={aoFalhar} />}
            {conta && aberta === 'bloqueios' && <AjustesDeProtecao />}
            {conta && aberta === 'atividade' && <Atividade aoFalhar={aoFalhar} />}
            {conta && aberta === 'voz' && (
              <>
                <Parte titulo={t('Microfone, som e câmera')}>
                  <Aparelhos />
                </Parte>
                <Parte titulo={t('Sons do Kymera')}>
                  <AjustarSons />
                </Parte>
              </>
            )}
            {aberta === 'idioma' && <EscolherIdioma />}
            {info?.linux && aberta === 'linux' && (
              <>
                <Linha titulo={t('Jogos de Windows')}>
                  <span>{info.linux.jogosDeWindows ?? t('Instale o umu-launcher ou o Wine')}</span>
                </Linha>
                <Linha titulo={t('Modo de desempenho')}>
                  <span>{info.linux.modoDesempenho ? t('Ligado durante o jogo') : t('Não disponível')}</span>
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
      <Parte titulo={t('Informações da conta')}>
        <Linha titulo={t('Nome')}>
          <span>{conta.nome}</span>
          <button type="button" className="secundario" onClick={() => setDialogo('nome')}>
            {t('Mudar nome')}
          </button>
        </Linha>
      </Parte>
      <Parte titulo={t('Formas de entrar')}>
        <FormasDeEntrar conta={conta} aoFalhar={aoFalhar} />
      </Parte>
      <Parte titulo={t('Apagar a conta')}>
        <Linha titulo={t('Apagar minha conta')} detalhe={t('Remove seus dados do servidor do Kymera. Não dá para desfazer.')}>
          <button type="button" className="secundario" aria-label={t('Apagar minha conta')} onClick={() => setDialogo('apagar')}>
            {t('Apagar')}
          </button>
        </Linha>
      </Parte>
      {dialogo === 'nome' && <DialogoNome atual={conta.nome} aoFechar={fechar} />}
      {dialogo === 'apagar' && (
        <Dialogo
          titulo={t('Apagar minha conta?')}
          confirmar={t('Apagar e sair')}
          perigo
          aoConfirmar={() => window.kymera.apagarDadosDeAmigos()}
          aoFechar={fechar}
        >
          <p>
            {t('Seu perfil, suas formas de entrar, seus amigos, pedidos e código são apagados do servidor, e você sai da conta. Não dá para desfazer. Os jogos e as horas deste computador continuam aqui.')}
          </p>
        </Dialogo>
      )}
    </>
  )
}

function Privacidade({ aoFalhar }: { aoFalhar: (erro: string) => void }) {
  const [ocultar, setOcultar] = useIpOculto()
  return (
    <>
      <Parte titulo={t('Privacidade nas chamadas')}>
        <LinhaComChave titulo={t('Ocultar meu IP')} detalhe={EXPLICACAO_DO_IP} ligada={ocultar} aoMudar={setOcultar} />
      </Parte>
      <OQueOsAmigosVeem aoFalhar={aoFalhar} />
      <Parte titulo={t('Seus dados')}>
        <SeusDados />
      </Parte>
    </>
  )
}

/** Uma chave para cada parte do perfil. */
function OQueOsAmigosVeem({ aoFalhar }: { aoFalhar: (erro: string) => void }) {
  const { escondidas, erro, salvando, buscar, mostrar } = usePartesEscondidas(aoFalhar)
  return (
    <Parte titulo={TITULO_DAS_PARTES}>
      <p className="nota">{EXPLICACAO_DAS_PARTES}</p>
      {erro ? (
        <Linha titulo={erro}>
          <button type="button" className="secundario" onClick={() => void buscar()}>
            {t('Tentar de novo')}
          </button>
        </Linha>
      ) : (
        PARTES_DO_PERFIL.map((parte) => (
          <LinhaComChave
            key={parte}
            titulo={NOMES_DAS_PARTES[parte].nome}
            detalhe={NOMES_DAS_PARTES[parte].detalhe}
            ligada={escondidas !== null && !escondidas.includes(parte)}
            desligada={escondidas === null || salvando}
            aoMudar={(aparece) => void mostrar(parte, aparece)}
          />
        ))
      )}
    </Parte>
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
        titulo={t('Mostrar a música que estou ouvindo')}
        detalhe={
          musica?.mostrar && musica.escondida
            ? t('Você está invisível, então seus amigos não veem a música.')
            : t('Seus amigos veem o nome da música e o artista enquanto ela toca no aplicativo do Spotify deste computador. Não precisa entrar na sua conta do Spotify.')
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
      <Linha titulo={t('Versão')} detalhe={SOBRE_O_ALPHA}>
        <span>
          <span data-testid="versao">{info?.versao ?? '…'}</span> Alpha
        </span>
      </Linha>
      <Linha titulo={t('Atualizações')} detalhe={SITUACAO[estado]}>
        {temVersaoNova(atualizacao) ? (
          <button type="button" className="principal" onClick={abrirAtualizacao}>
            {t('Ver atualização')}
          </button>
        ) : (
          estado !== 'indisponivel' && (
            <button
              type="button"
              className="secundario"
              disabled={estado === 'procurando' || estado === 'instalando'}
              onClick={procurar}
            >
              {t('Procurar atualizações')}
            </button>
          )
        )}
      </Linha>
      <Linha titulo={t('O que mudou')} detalhe={t('As novidades desta versão e das anteriores.')}>
        <button type="button" className="secundario" onClick={abrirNovidades}>
          {t('Novidades e histórico')}
        </button>
      </Linha>
      <Linha titulo={t('Sistema')}>
        <span>{info ? NOMES[info.sistema] : '…'}</span>
      </Linha>
    </>
  )
}
