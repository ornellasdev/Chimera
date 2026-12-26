import {
  ChevronDown,
  Grid2x2,
  HeadphoneOff,
  Headphones,
  Maximize,
  MessageSquareMore,
  Mic,
  MicOff,
  Minimize,
  MonitorPlay,
  MonitorUp,
  MonitorX,
  Phone,
  PictureInPicture2,
  Pin,
  PinOff,
  RectangleHorizontal,
  Settings,
  Shrink,
  SlidersHorizontal,
  Star,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
  createLucideIcon,
  type LucideIcon
} from 'lucide-react'
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import type { PessoaNaVoz } from '../../../compartilhado/api'
import { contar } from '../formato'
import { escolheSaida } from '../voz/aparelhos'
import type { SalaAberta } from '../voz/chamada'
import { useVoz } from '../voz/contexto'
import { ipOculto } from '../voz/ip'
import { ALTURAS_DE_QUEM_VE, ateOLiberado, nomeDaQualidade, SEM_LIMITE, type QualidadeFixa } from '../voz/qualidade'
import { quemTransmite, type Modo } from '../voz/vistas'
import { VOLUME_CHEIO } from '../voz/volumes'
import { Escolha } from './Aparelhos'
import { EscolherQualidade, QualidadeDaTela } from './EscolherQualidade'
import { Foto, Novas } from './ListaAmigos'
import { Menu } from './Menu'
import { ComMiniPerfil } from './MiniPerfil'
import { EfeitosSonoros, QuemTocou } from './Sons'
import { Vazio } from './Vazio'
import { NomeDaPessoa } from './Verificado'
import { Volume } from './Volume'
import { AoVivo } from './Voz'
import { t } from '../../../compartilhado/idioma'

const PARADO_MS = 3_000
/** A partir desta largura, o chat cabe ao lado das pessoas. */
const CABE_O_CHAT = '(min-width: 1181px)'
const TELA_ESTREITA = '(max-width: 520px)'

/** Uma mesa de botões, um para cada som. */
const MesaDeSons = createLucideIcon('MesaDeSons', [
  ['rect', { width: '20', height: '16', x: '2', y: '4', rx: '3', key: 'mesa' }],
  ['path', { d: 'M7 10h.01M12 10h.01M17 10h.01M7 14h.01M12 14h.01M17 14h.01', key: 'botoes' }]
])

const MODOS: { id: Modo; nome: string; icone: LucideIcon }[] = [
  { id: 'sala', nome: t('Sala'), icone: Users },
  { id: 'destaque', nome: t('Destaque'), icone: Star },
  { id: 'multiview', nome: 'Multiview', icone: Grid2x2 }
]

interface Teatro {
  aberto: boolean
  /** Abre a transmissão de alguém em toda a janela. */
  ver(pessoa: string): void
  alternar(): void
}

const ContextoDoTeatro = createContext<Teatro>({ aberto: false, ver() {}, alternar() {} })

interface Props {
  sala: SalaAberta
  /** Quem o servidor diz que está na sala. Dentro dela, vale o que a chamada sabe. */
  pessoas: PessoaNaVoz[]
  /** O nome do jogo que alguém está jogando. */
  jogoDe: (pessoa: string) => string | undefined
  /** Fica antes do nome da sala, como o botão de voltar. */
  antes?: ReactNode
  /** Fica no fim do alto, como as opções do canal. */
  opcoes?: ReactNode
  /** As mensagens da sala. */
  chat: ReactNode
  /** Mensagens que a pessoa ainda não leu. */
  novas: number
}

/** Uma sala por dentro: as pessoas, o que elas transmitem, os controles da chamada e o chat. */
export function Sala({ sala, pessoas, jogoDe, antes, opcoes, chat, novas }: Props) {
  const { chamada, estado, mudouTeatro } = useVoz()
  const dentro = chamada.estaEm(sala.onde)
  const presentes = dentro && estado.pessoas.length > 0 ? estado.pessoas : pessoas
  const modo = dentro ? estado.modo : 'sala'
  const palco = useRef<HTMLDivElement>(null)
  const cabeOChat = useLargura(CABE_O_CHAT)
  const [naSala, setNaSala] = useState(cabeOChat)
  /** Com uma transmissão na tela, o chat começa fechado, para ela ficar grande. */
  const [noVideo, setNoVideo] = useState(false)
  /** De onde a pessoa abriu o modo teatro, para sair dele voltar ao mesmo lugar. */
  const [veioDe, setVeioDe] = useState<'sala' | 'destaque' | null>(null)
  const emTeatro = veioDe !== null && modo === 'destaque'
  const [comChat, setComChat] = modo === 'sala' ? [naSala, setNaSala] : [noVideo, setNoVideo]

  useEffect(() => (dentro ? chamada.olhar() : undefined), [chamada, dentro])
  // Em uma janela que encolheu, o chat cobriria os controles.
  useEffect(() => setNaSala(cabeOChat), [cabeOChat])
  // Quem saiu do Destaque, ou ficou sem o que ver, começa de novo na próxima vez.
  useEffect(() => {
    if (modo !== 'destaque') setVeioDe(null)
  }, [modo])
  useEffect(() => {
    if (!emTeatro) return
    mudouTeatro?.(true)
    return () => mudouTeatro?.(false)
  }, [emTeatro, mudouTeatro])

  const teatro: Teatro = {
    aberto: emTeatro,
    ver(pessoa) {
      setVeioDe('sala')
      chamada.verComo('destaque', pessoa)
    },
    alternar() {
      setVeioDe(emTeatro ? null : 'destaque')
      if (veioDe === 'sala') chamada.verComo('sala')
    }
  }
  const mostrar = (id: Modo) => {
    setVeioDe(null)
    chamada.verComo(id)
  }
  const noEsc = useRef(() => {})
  noEsc.current = () => (comChat && !cabeOChat ? setComChat(false) : teatro.alternar())
  useEffect(() => {
    if (!emTeatro) return
    const tecla = (e: KeyboardEvent) => {
      // Um menu, um diálogo ou a tela cheia por cima fecham primeiro.
      const porCima = document.fullscreenElement ?? document.querySelector('dialog[open], .mini-perfil, .menu > [aria-expanded="true"]')
      if (e.key !== 'Escape' || porCima) return
      e.stopImmediatePropagation()
      noEsc.current()
    }
    window.addEventListener('keydown', tecla, true)
    return () => window.removeEventListener('keydown', tecla, true)
  }, [emTeatro])

  return (
    <ContextoDoTeatro value={teatro}>
    <section className={`sala-aberta modo-${modo}${emTeatro ? ' em-teatro' : ''}`} aria-label={sala.nome}>
      <header>
        {antes ?? <Volume2 aria-hidden size={26} />}
        <h2>{sala.nome}</h2>
        <span className="quantos" title={contar(presentes.length, t('pessoa'), t('pessoas'))}>
          <Users aria-hidden size={20} />
          {presentes.length}
          <span className="so-leitor"> {presentes.length === 1 ? t('pessoa') : t('pessoas')}</span>
        </span>
        {dentro && estado.desde !== null && <Duracao desde={estado.desde} />}
        <span className="folga" />
        {dentro && (
          <div className="modos-da-sala" role="group" aria-label={t('O que mostrar')}>
            {MODOS.map(({ id, nome, icone: Icone }) => (
              <button key={id} type="button" aria-pressed={modo === id && !emTeatro} onClick={() => mostrar(id)}>
                <Icone aria-hidden size={18} />
                {nome}
              </button>
            ))}
          </div>
        )}
        {modo === 'multiview' && <BotaoTelaCheia alvo={palco} nome={t('Todas em tela cheia')} />}
        {!comChat && (
          <button type="button" className="icone abrir-chat" aria-label={t('Abrir o chat')} title={t('Abrir o chat')} onClick={() => setComChat(true)}>
            <MessageSquareMore aria-hidden size={22} />
            <Novas quantas={novas} />
          </button>
        )}
        {opcoes}
      </header>
      <div className="palco" ref={palco}>
        {modo === 'sala' ? (
          <Quadros sala={sala} pessoas={presentes} dentro={dentro} />
        ) : (
          <Transmissoes pessoas={presentes} jogoDe={jogoDe} />
        )}
      </div>
      {dentro ? <Controles pessoas={presentes} /> : <Entrar sala={sala} cheia={presentes.length >= 8} />}
      {comChat && (
        <aside className="chat-da-sala" aria-label={t('Chat da sala')}>
          <header>
            <MessageSquareMore aria-hidden size={22} />
            <h2>{t('Chat da sala')}</h2>
            <button type="button" className="icone" data-volta aria-label={t('Fechar o chat')} title={t('Fechar o chat')} onClick={() => setComChat(false)}>
              <X aria-hidden size={22} />
            </button>
          </header>
          {chat}
        </aside>
      )}
    </section>
    </ContextoDoTeatro>
  )
}

function Entrar({ sala, cheia }: { sala: SalaAberta; cheia: boolean }) {
  const { chamada, disponivel } = useVoz()
  return (
    <div className="entrar-na-sala">
      <button type="button" className="principal" disabled={!disponivel || cheia} onClick={() => void chamada.entrar(sala)}>
        <Volume2 aria-hidden size={20} />
        {t('Entrar na sala')}
      </button>
      {cheia && <p>{t('A sala está cheia. Cabem 8 pessoas.')}</p>}
      {!disponivel && <p>{t('As chamadas ainda não estão ligadas no Kymera.')}</p>}
      {disponivel && !ipOculto() && <p>{t('Quem estiver na sala pode ver o seu IP. Dá para ocultar nas Configurações.')}</p>}
    </div>
  )
}

/** Há quanto tempo a pessoa está na sala. */
function Duracao({ desde }: { desde: number }) {
  const [agora, setAgora] = useState(Date.now)
  useEffect(() => {
    const relogio = setInterval(() => setAgora(Date.now()), 1_000)
    return () => clearInterval(relogio)
  }, [])
  const segundos = Math.max(0, Math.floor((agora - desde) / 1_000))
  const dois = (n: number) => String(n).padStart(2, '0')
  const horas = Math.floor(segundos / 3_600)
  const minutos = Math.floor(segundos / 60) % 60
  return (
    <time className="duracao" title={t('Há quanto tempo você está na sala')}>
      {horas > 0 ? `${horas}:${dois(minutos)}` : minutos}:{dois(segundos % 60)}
    </time>
  )
}

// As pessoas

function Quadros({ sala, pessoas, dentro }: { sala: SalaAberta; pessoas: PessoaNaVoz[]; dentro: boolean }) {
  const { chamada } = useVoz()
  const transmitindo = quemTransmite(pessoas)
  return (
    <>
      {pessoas.length === 0 ? (
        <Vazio icone={Users} titulo={t('Ninguém na sala ainda')} texto={t('Entre, e quem estiver no servidor vai ver você aqui.')} />
      ) : (
        <ul className="quadros" data-quantos={pessoas.length}>
          {pessoas.map((p) => (
            <Quadro key={p.id} pessoa={p} dentro={dentro} />
          ))}
        </ul>
      )}
      {dentro && 'amigo' in sala.onde && !pessoas.some((p) => !p.eu) && <p role="status">{t('Esperando {nome}…', { nome: sala.nome })}</p>}
      {dentro && transmitindo.length > 1 && (
        <Menu
          nome={t('Ver {quantos} transmissões', { quantos: transmitindo.length })}
          classe="ver-transmissoes"
          paraCima
          icone={
            <>
              <MonitorPlay aria-hidden size={22} />
              {t('Ver {quantos} transmissões', { quantos: transmitindo.length })}
              <ChevronDown aria-hidden size={18} />
            </>
          }
        >
          {transmitindo.map((p) => (
            <button key={p.id} type="button" onClick={() => chamada.verComo('destaque', p.id)}>
              {p.eu ? t('A sua') : p.nome}
            </button>
          ))}
          <button type="button" onClick={() => chamada.verComo('multiview')}>
            {t('Todas no Multiview')}
          </button>
        </Menu>
      )}
    </>
  )
}

/** Uma pessoa: a câmera dela, ou a foto. De quem transmite, também o botão para assistir. */
function Quadro({ pessoa, dentro }: { pessoa: PessoaNaVoz; dentro: boolean }) {
  const { chamada, estado } = useVoz()
  const { id, eu, nome, mudo, surdo, tela } = pessoa
  const { ver } = useContext(ContextoDoTeatro)
  const minha = dentro && eu
  const paraVer = dentro && tela && !eu
  const camera = minha ? estado.minhaCamera : dentro ? estado.cameras.get(id) : undefined
  /** Sem a câmera, a própria pessoa vê ali o que está transmitindo. */
  const previa = minha && !camera ? estado.minhaTela : null
  const falando = estado.falando.has(id)
  const efeito = dentro ? estado.efeitos.get(id) : undefined
  const Icone = surdo ? HeadphoneOff : mudo ? MicOff : Mic
  return (
    <li className={falando ? 'quadro-da-pessoa falando' : 'quadro-da-pessoa'}>
      {camera ? (
        <Imagem imagem={camera} rotulo={eu ? t('Sua câmera') : t('Câmera de {nome}', { nome })} classe={eu ? 'espelho' : undefined} />
      ) : previa ? (
        <Imagem imagem={previa} rotulo={t('Sua tela')} classe="inteira" />
      ) : (
        <>
          {pessoa.avatar && <img className="fundo" src={pessoa.avatar} alt="" />}
          {!paraVer && <Foto key={pessoa.avatar} pessoa={pessoa} />}
        </>
      )}
      {paraVer && (
        <button type="button" className="principal ver-tela" aria-label={t('Ver tela de {nome}', { nome })} onClick={() => ver(id)}>
          <MonitorPlay aria-hidden size={20} />
          {t('Ver tela')}
        </button>
      )}
      <p>
        <Icone role="img" aria-label={surdo ? t('Sem ouvir') : mudo ? t('Microfone desligado') : t('Microfone ligado')} size={18} />
        <span>
          <NomeDaPessoa pessoa={pessoa} />
          {eu && t(' (você)')}
        </span>
        {falando && (
          <span className="ondas" role="img" aria-label={t('Falando')}>
            <i />
            <i />
            <i />
            <i />
          </span>
        )}
        {dentro && estado.ligando.has(id) && <span role="status">{t('Conectando…')}</span>}
      </p>
      {efeito && (
        <span key={efeito.id} className="efeito-tocado" role="img" aria-label={t('Tocou {nome}', { nome: efeito.nome })}>
          {efeito.emoji}
        </span>
      )}
      {tela && <AoVivo nome={eu ? t('você') : nome} aoVer={minha ? () => chamada.verComo('destaque', id) : undefined} />}
    </li>
  )
}

// As transmissões

function Transmissoes({ pessoas, jogoDe }: { pessoas: PessoaNaVoz[]; jogoDe: Props['jogoDe'] }) {
  const { estado, escolherTela } = useVoz()
  const { modo, destaque } = estado
  const todas = quemTransmite(pessoas)
  const grande = todas.find((p) => p.id === destaque)
  if (todas.length === 0) {
    return (
      <Vazio icone={MonitorPlay} titulo={t('Ninguém está transmitindo agora')} texto={t('Quando alguém começar, a transmissão aparece aqui.')}>
        <div className="acoes">
          <button type="button" className="secundario" onClick={escolherTela}>
            <MonitorUp aria-hidden size={18} />
            {t('Transmitir a tela')}
          </button>
        </div>
      </Vazio>
    )
  }
  if (modo === 'destaque') {
    return grande && <Transmissao key={grande.id} pessoa={grande} jogo={jogoDe(grande.id)} todas={todas} tamanho="destaque" />
  }
  const outras = todas.filter((p) => p !== grande)
  return (
    <div className={grande ? 'multiview com-grande' : 'multiview'}>
      {grande && <Transmissao key={grande.id} pessoa={grande} jogo={jogoDe(grande.id)} todas={todas} tamanho="grande" />}
      {outras.length > 0 && (
        <div className="outras" data-quantos={outras.length}>
          {outras.map((p) => (
            <Transmissao key={p.id} pessoa={p} jogo={jogoDe(p.id)} todas={todas} tamanho="pequena" />
          ))}
        </div>
      )}
    </div>
  )
}

interface PropsTransmissao {
  pessoa: PessoaNaVoz
  jogo: string | undefined
  todas: PessoaNaVoz[]
  tamanho: 'destaque' | 'grande' | 'pequena'
}

/** Uma transmissão, com os controles por cima dela. */
function Transmissao({ pessoa, jogo, todas, tamanho }: PropsTransmissao) {
  const { chamada, estado, janelinha, alternarJanelinha } = useVoz()
  const teatro = useContext(ContextoDoTeatro)
  const { id, eu, nome } = pessoa
  const quadro = useRef<HTMLElement>(null)
  const parado = useParado(quadro)
  const imagem = eu ? estado.minhaTela : estado.telas.get(id)
  const qualidade = eu ? estado.qualidade : ateOLiberado(estado.pedidas.get(id) ?? SEM_LIMITE)
  const pequena = tamanho === 'pequena'
  const outras = todas.filter((p) => p.id !== id)
  const dono = eu ? t('Sua transmissão') : nome
  const fixar = (
    <button
      type="button"
      className="icone"
      aria-label={pequena ? t('Pôr {dono} em destaque', { dono }) : t('Deixar todas do mesmo tamanho')}
      title={pequena ? t('Pôr em destaque') : t('Deixar todas do mesmo tamanho')}
      onClick={() => chamada.verComo('multiview', pequena ? id : null)}
    >
      {pequena ? <Pin aria-hidden size={20} /> : <PinOff aria-hidden size={20} />}
    </button>
  )
  return (
    <figure ref={quadro} className={`transmissao ${tamanho === 'destaque' ? 'unica' : tamanho}${parado ? ' parado' : ''}`} aria-label={eu ? t('A sua transmissão') : t('Transmissão de {nome}', { nome })}>
      {imagem ? (
        <Imagem imagem={imagem} rotulo={eu ? t('Sua tela') : t('Vídeo de {nome}', { nome })} classe="inteira" aoClicarDuasVezes={() => alternarTelaCheia(quadro.current)} />
      ) : (
        <p role="status">{t('Abrindo a transmissão de {nome}…', { nome })}</p>
      )}
      <figcaption>
        <Foto key={pessoa.avatar} pessoa={pessoa} />
        <strong>
          <ComMiniPerfil pessoa={pessoa}>{eu ? t('Você') : nome}</ComMiniPerfil>
        </strong>
        {jogo && <span className="jogo">{jogo}</span>}
        <span className="ao-vivo">{t('Ao vivo')}</span>
        {tamanho === 'destaque' && outras.length > 0 && (
          <Menu nome={t('Trocar de transmissão')} icone={<ChevronDown aria-hidden size={20} />}>
            {outras.map((p) => (
              <button key={p.id} type="button" onClick={() => chamada.verComo('destaque', p.id)}>
                {p.eu ? t('A sua') : p.nome}
              </button>
            ))}
          </Menu>
        )}
        <span className="folga" />
        {tamanho === 'destaque' && <SeloDaQualidade qualidade={qualidade} />}
        {tamanho !== 'destaque' && todas.length > 1 && fixar}
        {tamanho !== 'destaque' && <BotaoTelaCheia alvo={quadro} nome={t('{dono} em tela cheia', { dono })} />}
      </figcaption>
      <div className="pe-do-video">
        {eu ? <QuemEstaVendo pessoas={estado.pessoas} /> : <VolumeDaTransmissao pessoa={pessoa} soBotao={pequena} comNumero={tamanho === 'grande'} />}
        <span className="folga" />
        {tamanho === 'grande' && <SeloDaQualidade qualidade={qualidade} />}
        {!pequena && (
          <Menu nome={t('Qualidade')} paraCima icone={<Settings aria-hidden size={22} />}>
            <QualidadeDaTransmissao pessoa={pessoa} />
          </Menu>
        )}
        {tamanho === 'destaque' && !eu && alternarJanelinha && (
          <button
            type="button"
            className="icone"
            aria-label={t('Janela por cima dos outros programas')}
            title={t('Janela por cima dos outros programas')}
            aria-pressed={janelinha === id}
            disabled={!imagem}
            onClick={() => alternarJanelinha(id)}
          >
            <PictureInPicture2 aria-hidden size={22} />
          </button>
        )}
        {tamanho === 'destaque' && (
          <button
            type="button"
            className="icone"
            data-volta={teatro.aberto || undefined}
            aria-label={teatro.aberto ? t('Sair do modo teatro') : t('Modo teatro')}
            title={teatro.aberto ? t('Sair do modo teatro (Esc)') : t('Modo teatro')}
            onClick={teatro.alternar}
          >
            {teatro.aberto ? <Shrink aria-hidden size={22} /> : <RectangleHorizontal aria-hidden size={22} />}
          </button>
        )}
        {tamanho === 'destaque' && <BotaoTelaCheia alvo={quadro} nome={t('{dono} em tela cheia', { dono })} />}
      </div>
    </figure>
  )
}

/** A qualidade escolhida, e não a de cada instante: o número fica parado durante a transmissão. */
const SeloDaQualidade = ({ qualidade }: { qualidade: QualidadeFixa }) => (
  <span className="selo-da-qualidade">{nomeDaQualidade(qualidade)}</span>
)

const LIMITES = {
  internet: t('A internet está segurando a qualidade.'),
  aparelho: t('Este aparelho está segurando a qualidade.')
} as const

/** Para quem a própria tela vai. */
function QuemEstaVendo({ pessoas }: { pessoas: PessoaNaVoz[] }) {
  const { estado } = useVoz()
  const limite = [...estado.enviando.values()].find((l) => l !== null)
  const nomes = [...estado.enviando.keys()].map((id) => pessoas.find((p) => p.id === id)?.nome ?? t('Alguém'))
  return (
    <p className="quem-ve">
      {nomes.length === 0 ? t('Ninguém está vendo ainda.') : t('Vendo agora: {nomes}.', { nomes: nomes.join(', ') })}
      {limite && <span>{LIMITES[limite]}</span>}
    </p>
  )
}

/** A qualidade para mandar ou para receber. */
function QualidadeDaTransmissao({ pessoa: { id, eu, nome } }: { pessoa: PessoaNaVoz }) {
  const { chamada, estado } = useVoz()
  return (
    <div className="ajuste-da-qualidade">
      {eu ? (
        <QualidadeDaTela />
      ) : (
        <EscolherQualidade
          de={t('do vídeo de {nome}', { nome })}
          valor={estado.pedidas.get(id) ?? SEM_LIMITE}
          alturas={ALTURAS_DE_QUEM_VE}
          aoMudar={(q) => chamada.pedirQualidade(id, q)}
        />
      )}
    </div>
  )
}

interface PropsVolume {
  pessoa: PessoaNaVoz
  soBotao?: boolean
  comNumero?: boolean
}

function VolumeDaTransmissao({ pessoa: { id, nome }, soBotao, comNumero }: PropsVolume) {
  const { chamada, estado } = useVoz()
  if (estado.telasMudas.has(id)) {
    return (
      <p className="quem-ve" title={t('Quem transmite não mandou o som')}>
        <VolumeX aria-hidden size={20} />
        {!soBotao && t('Sem som')}
      </p>
    )
  }
  const { tela } = estado.volumes.get(id) ?? VOLUME_CHEIO
  const calada = estado.semSom.has(id) || tela === 0
  const rotulo = calada ? t('Ligar o som de {nome}', { nome }) : t('Desligar o som de {nome}', { nome })
  return (
    <div className="volume">
      <button
        type="button"
        className="icone"
        aria-label={rotulo}
        title={rotulo}
        onClick={() => (tela === 0 ? chamada.mudarVolume(id, { tela: 1 }) : chamada.calarTela(id, !calada))}
      >
        {calada ? <VolumeX aria-hidden size={22} /> : <Volume2 aria-hidden size={22} />}
      </button>
      {!soBotao && (
        <Volume rotulo={t('Volume da transmissão de {nome}', { nome })} valor={calada ? 0 : tela} comNumero={comNumero} aoMudar={(v) => chamada.mudarVolume(id, { tela: v })} />
      )}
    </div>
  )
}

// Os controles da chamada

function Controles({ pessoas }: { pessoas: PessoaNaVoz[] }) {
  const { chamada, estado, escolherTela } = useVoz()
  const { mudo, surdo, minhaTela, minhaCamera, situacao, modo } = estado
  const conectada = situacao === 'conectada'
  const outras = pessoas.filter((p) => !p.eu)
  /** Em um celular em pé, os aparelhos dividem o menu com os volumes. */
  const estreita = useLargura(TELA_ESTREITA)
  return (
    <div className="controles" role="group" aria-label={t('Controles da chamada')}>
      {!conectada && <p role="status">{situacao === 'entrando' ? t('Conectando…') : t('Reconectando…')}</p>}
      {modo !== 'sala' && <QuemTocou />}
      <span className="microfone">
        <Controle nome={t('Microfone')} ligado={!mudo} dica={mudo ? t('Ligar o microfone') : t('Desligar o microfone')} aoClicar={() => chamada.mudarMicrofone()}>
          {mudo ? <MicOff aria-hidden size={24} /> : <Mic aria-hidden size={24} />}
        </Controle>
        {!estreita && (
          <Menu nome={t('Escolher microfone e som')} paraCima icone={<ChevronDown aria-hidden size={18} />}>
            <EscolherAparelhos />
          </Menu>
        )}
      </span>
      <Controle nome={t('Som da chamada')} ligado={!surdo} dica={surdo ? t('Voltar a ouvir') : t('Parar de ouvir')} aoClicar={() => chamada.mudarFone()}>
        {surdo ? <HeadphoneOff aria-hidden size={24} /> : <Headphones aria-hidden size={24} />}
      </Controle>
      <Controle
        nome={t('Câmera')}
        ligado={minhaCamera !== null}
        dica={minhaCamera ? t('Desligar a câmera') : t('Ligar a câmera')}
        desligado={!conectada}
        aoClicar={() => void (minhaCamera ? chamada.desligarCamera() : chamada.ligarCamera())}
      >
        {minhaCamera ? <Video aria-hidden size={24} /> : <VideoOff aria-hidden size={24} />}
      </Controle>
      <button
        type="button"
        className={minhaTela ? 'icone transmitindo' : 'icone'}
        aria-label={minhaTela ? t('Parar de transmitir') : t('Transmitir a tela')}
        title={minhaTela ? t('Parar de transmitir') : t('Transmitir a tela')}
        disabled={!conectada}
        onClick={() => (minhaTela ? void chamada.pararTela() : escolherTela())}
      >
        {minhaTela ? <MonitorX aria-hidden size={24} /> : <MonitorUp aria-hidden size={24} />}
      </button>
      <Menu nome={t('Efeitos sonoros')} paraCima fica icone={<MesaDeSons aria-hidden size={24} />}>
        <EfeitosSonoros />
      </Menu>
      {(estreita || outras.length > 0) && (
        <Menu nome={estreita ? t('Volumes e aparelhos') : t('Volume de cada pessoa')} paraCima icone={<SlidersHorizontal aria-hidden size={24} />}>
          {outras.length > 0 && (
            <div className="volumes">
              {outras.map((p) => (
                <div key={p.id}>
                  <ComMiniPerfil pessoa={p}>{p.nome}</ComMiniPerfil>
                  <Volume
                    rotulo={t('Volume de {nome}', { nome: p.nome })}
                    valor={(estado.volumes.get(p.id) ?? VOLUME_CHEIO).voz}
                    comNumero
                    aoMudar={(voz) => chamada.mudarVolume(p.id, { voz })}
                  />
                </div>
              ))}
            </div>
          )}
          {estreita && <EscolherAparelhos />}
        </Menu>
      )}
      <button type="button" className="icone desligar" aria-label={t('Sair da chamada')} title={t('Sair da chamada')} onClick={() => void chamada.sair()}>
        <Phone aria-hidden size={26} />
      </button>
    </div>
  )
}

function EscolherAparelhos() {
  const { chamada } = useVoz()
  return (
    <div className="aparelhos">
      <Escolha tipo="audioinput" rotulo={escolheSaida ? t('Microfone') : t('Microfone e som')} vez={0} aoMudar={() => void chamada.trocarMicrofone()} />
      {escolheSaida && <Escolha tipo="audiooutput" rotulo={t('Saída de som')} vez={0} aoMudar={() => chamada.trocarSaida()} />}
      <Escolha tipo="videoinput" rotulo={t('Câmera')} vez={0} aoMudar={() => void chamada.trocarCamera()} />
    </div>
  )
}

interface PropsControle {
  nome: string
  dica: string
  ligado: boolean
  desligado?: boolean
  aoClicar: () => void
  children: ReactNode
}

function Controle({ nome, dica, ligado, desligado, aoClicar, children }: PropsControle) {
  return (
    <button type="button" className="icone" aria-label={nome} aria-pressed={ligado} title={dica} disabled={desligado} onClick={aoClicar}>
      {children}
    </button>
  )
}

// Miudezas

interface PropsImagem {
  imagem: MediaStream
  rotulo: string
  classe?: string
  aoClicarDuasVezes?: () => void
}

function Imagem({ imagem, rotulo, classe, aoClicarDuasVezes }: PropsImagem) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    video.current!.srcObject = imagem
  }, [imagem])
  return <video ref={video} autoPlay playsInline muted className={classe} aria-label={rotulo} onDoubleClick={aoClicarDuasVezes} />
}

const alternarTelaCheia = (alvo: Element | null) =>
  void (document.fullscreenElement === alvo ? document.exitFullscreen() : alvo?.requestFullscreen())

function BotaoTelaCheia({ alvo, nome }: { alvo: RefObject<Element | null>; nome: string }) {
  const [cheia, setCheia] = useState(false)
  useEffect(() => {
    const mudou = () => setCheia(document.fullscreenElement !== null && document.fullscreenElement === alvo.current)
    document.addEventListener('fullscreenchange', mudou)
    return () => document.removeEventListener('fullscreenchange', mudou)
  }, [alvo])
  const rotulo = cheia ? t('Sair da tela cheia') : nome
  return (
    <button type="button" className="icone" aria-label={rotulo} title={rotulo} onClick={() => alternarTelaCheia(alvo.current)}>
      {cheia ? <Minimize aria-hidden size={22} /> : <Maximize aria-hidden size={22} />}
    </button>
  )
}

/** Se a janela tem a largura pedida agora. */
function useLargura(pedida: string): boolean {
  const { ouvir, ver } = useMemo(() => {
    const largura = window.matchMedia(pedida)
    return {
      ouvir(avisar: () => void) {
        largura.addEventListener('change', avisar)
        return () => largura.removeEventListener('change', avisar)
      },
      ver: () => largura.matches
    }
  }, [pedida])
  return useSyncExternalStore(ouvir, ver)
}

/** Em tela cheia e no modo teatro, os controles somem quando a pessoa para de se mexer. */
function useParado(quadro: RefObject<HTMLElement | null>): boolean {
  const [parado, setParado] = useState(false)
  useEffect(() => {
    let prazo: ReturnType<typeof setTimeout> | undefined
    const mexeu = () => {
      setParado(false)
      clearTimeout(prazo)
      prazo = setTimeout(() => setParado(true), PARADO_MS)
    }
    // No celular deitado, os botões da sala somem junto, e usá-los também conta.
    const alvo = quadro.current!.closest<HTMLElement>('.sala-aberta')!
    const eventos = ['pointermove', 'pointerdown', 'keydown', 'fullscreenchange'] as const
    for (const evento of eventos) alvo.addEventListener(evento, mexeu)
    mexeu()
    return () => {
      clearTimeout(prazo)
      for (const evento of eventos) alvo.removeEventListener(evento, mexeu)
    }
  }, [quadro])
  return parado
}
