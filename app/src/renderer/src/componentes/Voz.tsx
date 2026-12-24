import {
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  Headphones,
  HeadphoneOff,
  Maximize,
  MessageSquareText,
  Mic,
  MicOff,
  MonitorPlay,
  MonitorUp,
  MonitorX,
  Phone,
  PhoneOff,
  Volume2,
  VolumeX,
  X
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { AmigoNaTela, PessoaNaVoz, Sala } from '../../../compartilhado/api'
import toque from '../../../../../Sons/OGG/geral.ogg'
import { contar } from '../formato'
import type { SalaAberta } from '../voz/chamada'
import { useVoz } from '../voz/contexto'
import { usarSaida } from '../voz/aparelhos'
import { ipOculto } from '../voz/ip'
import { ALTURAS_DE_QUEM_VE, descreverMedida, SEM_LIMITE } from '../voz/qualidade'
import { EscolherQualidade } from './EscolherQualidade'
import { Foto } from './ListaAmigos'

const INTERVALO_DO_TOQUE_MS = 3_000

/** O microfone, o fone e o botão de desligar, sempre à mão durante uma chamada. */
export function PainelDeVoz({ aoAbrir }: { aoAbrir: (sala: SalaAberta) => void }) {
  const { chamada, estado } = useVoz()
  const { sala, situacao, mudo, surdo } = estado
  if (!sala) {
    return (
      <footer className="voz">
        <VolumeX aria-hidden size={20} />
        <p>
          <strong>Voz desconectada</strong>
          Nenhuma sala aberta
        </p>
      </footer>
    )
  }
  return (
    <footer className="voz ligada">
      <button type="button" className="sala" title={`Abrir ${sala.nome}`} onClick={() => aoAbrir(sala)}>
        <strong role="status">{{ entrando: 'Conectando…', voltando: 'Reconectando…', conectada: 'Voz conectada', parada: '' }[situacao]}</strong>
        <span>{sala.nome}</span>
      </button>
      <button
        type="button"
        className="icone"
        aria-label="Microfone"
        aria-pressed={!mudo}
        title={mudo ? 'Ligar o microfone' : 'Desligar o microfone'}
        onClick={() => chamada.mudarMicrofone()}
      >
        {mudo ? <MicOff aria-hidden size={20} /> : <Mic aria-hidden size={20} />}
      </button>
      <button
        type="button"
        className="icone"
        aria-label="Som da chamada"
        aria-pressed={!surdo}
        title={surdo ? 'Voltar a ouvir' : 'Parar de ouvir'}
        onClick={() => chamada.mudarFone()}
      >
        {surdo ? <HeadphoneOff aria-hidden size={20} /> : <Headphones aria-hidden size={20} />}
      </button>
      <button type="button" className="icone desligar" aria-label="Sair da chamada" title="Sair da chamada" onClick={() => void chamada.sair()}>
        <PhoneOff aria-hidden size={20} />
      </button>
    </footer>
  )
}

/** Quem está em uma sala, na lista de canais. */
export function PessoasNaSala({ pessoas }: { pessoas: PessoaNaVoz[] }) {
  const { estado } = useVoz()
  if (pessoas.length === 0) return null
  return (
    <ul className="na-sala">
      {pessoas.map((p) => (
        <li key={p.id} className={estado.falando.has(p.id) ? 'falando' : undefined}>
          <Foto key={p.avatar} pessoa={p} />
          <span>{p.nome}</span>
          <Situacao pessoa={p} />
        </li>
      ))}
    </ul>
  )
}

function Situacao({ pessoa: { mudo, surdo, tela } }: { pessoa: PessoaNaVoz }) {
  return (
    <>
      {tela && <MonitorPlay role="img" aria-label="Transmitindo" size={16} />}
      {surdo ? (
        <HeadphoneOff role="img" aria-label="Sem ouvir" size={16} />
      ) : (
        mudo && <MicOff role="img" aria-label="Microfone desligado" size={16} />
      )}
    </>
  )
}

interface PropsSala {
  sala: SalaAberta
  /** Quem o servidor diz que está na sala. Dentro dela, vale o que a chamada sabe. */
  pessoas: PessoaNaVoz[]
}

/** A sala por dentro, em duas áreas: quem está em voz, com os controles, e o que está sendo transmitido. */
export function SalaDeVoz({ sala, pessoas }: PropsSala) {
  const { chamada, estado, disponivel, escolherTela } = useVoz()
  const dentro = chamada.estaEm(sala.onde)
  const presentes = dentro && estado.pessoas.length > 0 ? estado.pessoas : pessoas
  const { mudo, surdo, comCamera, minhaTela } = estado
  const conectada = estado.situacao === 'conectada'
  return (
    <div className="sala-de-voz">
      <section className="area" aria-label="Voz">
        <header>
          <Volume2 aria-hidden size={18} />
          <h3>Voz</h3>
          <span>{contar(presentes.length, 'pessoa', 'pessoas')}</span>
          {dentro && !conectada && <span role="status">{estado.situacao === 'entrando' ? 'Conectando…' : 'Reconectando…'}</span>}
        </header>
        {presentes.length > 0 ? (
          <ul className="presentes">
            {presentes.map((p) => (
              <Presente key={p.id} pessoa={p} dentro={dentro} />
            ))}
          </ul>
        ) : (
          <p>Ninguém na sala ainda.</p>
        )}
        {dentro && 'amigo' in sala.onde && !presentes.some((p) => !p.eu) && <p role="status">Esperando {sala.nome}…</p>}
        <div className="acoes">
          {dentro ? (
            <>
              <button
                type="button"
                className="icone controle"
                aria-label="Microfone"
                aria-pressed={!mudo}
                title={mudo ? 'Ligar o microfone' : 'Desligar o microfone'}
                onClick={() => chamada.mudarMicrofone()}
              >
                {mudo ? <MicOff aria-hidden size={20} /> : <Mic aria-hidden size={20} />}
              </button>
              <button
                type="button"
                className="icone controle"
                aria-label="Som da chamada"
                aria-pressed={!surdo}
                title={surdo ? 'Voltar a ouvir' : 'Parar de ouvir'}
                onClick={() => chamada.mudarFone()}
              >
                {surdo ? <HeadphoneOff aria-hidden size={20} /> : <Headphones aria-hidden size={20} />}
              </button>
              {minhaTela ? (
                <button type="button" className="secundario" onClick={() => void chamada.pararTela()}>
                  {comCamera ? <CameraOff aria-hidden size={18} /> : <MonitorX aria-hidden size={18} />}
                  {comCamera ? 'Desligar a câmera' : 'Parar de transmitir'}
                </button>
              ) : (
                <>
                  <button type="button" className="secundario" disabled={!conectada} onClick={() => void chamada.ligarCamera()}>
                    <Camera aria-hidden size={18} />
                    Ligar a câmera
                  </button>
                  <button type="button" className="secundario" disabled={!conectada} onClick={escolherTela}>
                    <MonitorUp aria-hidden size={18} />
                    Transmitir a tela
                  </button>
                </>
              )}
              <button type="button" className="perigo" onClick={() => void chamada.sair()}>
                <PhoneOff aria-hidden size={18} />
                Sair
              </button>
            </>
          ) : (
            <button type="button" className="principal" disabled={!disponivel} onClick={() => void chamada.entrar(sala)}>
              <Volume2 aria-hidden size={18} />
              Entrar na sala
            </button>
          )}
        </div>
        {disponivel && !dentro && !ipOculto() && <p>Quem estiver na sala pode ver o seu IP. Dá para ocultar nas Configurações.</p>}
        {!disponivel && <p>As chamadas ainda não estão ligadas no Kymera.</p>}
        {!dentro && presentes.length > 0 && <p>Cabem 8 pessoas na sala.</p>}
      </section>
      {dentro && <Transmissoes pessoas={presentes} />}
    </div>
  )
}

function Presente({ pessoa, dentro }: { pessoa: PessoaNaVoz; dentro: boolean }) {
  const { estado } = useVoz()
  const { mudo, surdo, tela } = pessoa
  const falando = estado.falando.has(pessoa.id)
  const Icone = surdo ? HeadphoneOff : mudo ? MicOff : Mic
  const situacao = surdo ? 'Sem ouvir' : mudo ? 'Microfone desligado' : falando ? 'Falando' : 'Microfone ligado'
  return (
    <li className={falando ? 'falando' : undefined}>
      <Foto key={pessoa.avatar} pessoa={pessoa} />
      <div>
        <strong title={pessoa.nome}>
          {pessoa.nome}
          {pessoa.eu && ' (você)'}
        </strong>
        <p className={surdo || mudo ? 'desligado' : undefined}>
          <Icone aria-hidden size={15} />
          {dentro && estado.ligando.has(pessoa.id) ? 'Conectando…' : situacao}
        </p>
      </div>
      {tela && <MonitorPlay role="img" aria-label="Transmitindo" size={20} />}
    </li>
  )
}

/** O que as pessoas da sala transmitem, inclusive a própria. Some quando ninguém transmite. */
function Transmissoes({ pessoas }: { pessoas: PessoaNaVoz[] }) {
  const { chamada, estado } = useVoz()
  const outras = pessoas.filter((p) => !p.eu && (p.tela || estado.telas.has(p.id)))
  if (outras.length === 0 && !estado.minhaTela) return null
  return (
    <section className="area" aria-label="Transmissão">
      <header>
        <MonitorPlay aria-hidden size={18} />
        <h3>Transmissão</h3>
      </header>
      <div className="transmissoes">
        {outras.map((p) =>
          estado.telas.has(p.id) ? (
            <Assistindo key={p.id} pessoa={p} />
          ) : (
            <div key={p.id} className="convite-para-ver">
              <p>
                <strong>{p.nome}</strong> está transmitindo.
              </p>
              <button type="button" className="principal" onClick={() => chamada.assistir(p.id)}>
                <MonitorPlay aria-hidden size={18} />
                Assistir
              </button>
            </div>
          )
        )}
        {estado.minhaTela && <MinhaTransmissao imagem={estado.minhaTela} pessoas={pessoas} />}
      </div>
    </section>
  )
}

/** A imagem de outra pessoa, com a qualidade que chega e a que se pede a ela. */
function Assistindo({ pessoa: { id, nome } }: { pessoa: PessoaNaVoz }) {
  const { chamada, estado } = useVoz()
  const imagem = estado.telas.get(id)
  const medida = estado.recebendo.get(id)
  const video = useRef<HTMLVideoElement>(null)
  return (
    <figure className="tela">
      {imagem ? <Video ref={video} imagem={imagem} rotulo={`Vídeo de ${nome}`} /> : <p role="status">Abrindo o vídeo de {nome}…</p>}
      <div className="sobre-o-video">
        <button type="button" className="icone" aria-label={`Ver ${nome} em tela cheia`} title="Tela cheia" onClick={() => alternarTelaCheia(video.current)}>
          <Maximize aria-hidden size={20} />
        </button>
        <button type="button" className="icone" aria-label={`Parar de ver ${nome}`} title="Parar de ver" onClick={() => chamada.pararDeAssistir(id)}>
          <X aria-hidden size={20} />
        </button>
      </div>
      <figcaption>
        <p>
          <strong>{nome}</strong>
          <span>{medida ? descreverMedida(medida) : 'Esperando a imagem…'}</span>
        </p>
        <EscolherQualidade
          de={`do vídeo de ${nome}`}
          valor={estado.pedidas.get(id) ?? SEM_LIMITE}
          alturas={ALTURAS_DE_QUEM_VE}
          semLimite="Automática"
          aoMudar={(q) => chamada.pedirQualidade(id, q)}
        />
      </figcaption>
    </figure>
  )
}

const LIMITES = {
  internet: 'A internet está segurando a qualidade.',
  aparelho: 'Este aparelho está segurando a qualidade.'
} as const

/** A prévia do que a pessoa transmite, para quem vai e com que qualidade. */
function MinhaTransmissao({ imagem, pessoas }: { imagem: MediaStream; pessoas: PessoaNaVoz[] }) {
  const { chamada, estado, escolhas } = useVoz()
  const { comCamera, enviando, qualidade } = estado
  const limite = [...enviando.values()].find((m) => m?.limite)?.limite
  return (
    <figure className="tela minha">
      <Video imagem={imagem} rotulo={comCamera ? 'Sua câmera' : 'Sua tela'} espelho={comCamera} />
      <figcaption>
        <p>
          <strong>{comCamera ? 'Sua câmera está ligada' : 'Você está transmitindo a tela'}</strong>
          {enviando.size === 0 && <span>Ninguém está vendo ainda.</span>}
        </p>
        {enviando.size > 0 && (
          <ul aria-label="Quem está vendo">
            {[...enviando].map(([id, medida]) => (
              <li key={id}>
                <span>{pessoas.find((p) => p.id === id)?.nome ?? 'Alguém'}</span>
                {medida ? descreverMedida(medida) : 'Começando…'}
              </li>
            ))}
          </ul>
        )}
        {limite && <p>{LIMITES[limite]}</p>}
        {!comCamera && (
          <EscolherQualidade
            de="da sua tela"
            valor={qualidade}
            alturas={escolhas.alturas}
            semLimite={escolhas.semLimite}
            aoMudar={(q) => void chamada.mudarQualidade(q)}
          />
        )}
      </figcaption>
    </figure>
  )
}

interface PropsVideo {
  imagem: MediaStream
  rotulo: string
  espelho?: boolean
  ref?: RefObject<HTMLVideoElement | null>
}

const alternarTelaCheia = (video: HTMLVideoElement | null) =>
  void (document.fullscreenElement ? document.exitFullscreen() : video?.requestFullscreen())

function Video({ imagem, rotulo, espelho, ref }: PropsVideo) {
  const proprio = useRef<HTMLVideoElement>(null)
  const video = ref ?? proprio
  useEffect(() => {
    video.current!.srcObject = imagem
  }, [imagem, video])
  return (
    <video
      ref={video}
      autoPlay
      playsInline
      muted
      className={espelho ? 'espelho' : undefined}
      aria-label={rotulo}
      title="Clique duas vezes para ocupar a tela toda"
      onDoubleClick={() => alternarTelaCheia(video.current)}
    />
  )
}

/** Liga para o amigo, ou entra na chamada em que ele já está. */
export function BotaoLigar({ amigo }: { amigo: Pick<AmigoNaTela, 'id' | 'nome'> }) {
  const { chamada, disponivel } = useVoz()
  if (!disponivel || chamada.estaEm({ amigo: amigo.id })) return null
  const rotulo = `Ligar para ${amigo.nome}`
  return (
    <button
      type="button"
      className="icone ligar"
      aria-label={rotulo}
      title={rotulo}
      onClick={() => void chamada.entrar({ onde: { amigo: amigo.id }, nome: amigo.nome })}
    >
      <Phone aria-hidden size={22} />
    </button>
  )
}

/** A chamada com o amigo, no alto da conversa com ele. */
export function ChamadaComAmigo({ amigo }: { amigo: Pick<AmigoNaTela, 'id' | 'nome'> }) {
  const { chamada, chamadas } = useVoz()
  const onde: Sala = { amigo: amigo.id }
  if (!chamada.estaEm(onde)) return null
  return <SalaDeVoz sala={{ onde, nome: amigo.nome }} pessoas={chamadas.find((c) => c.amigo === amigo.id)?.pessoas ?? []} />
}

/** As mensagens com o amigo. Durante a chamada, elas ganham a própria área, separada da voz e da transmissão. */
export function ChatComAmigo({ amigo, children }: { amigo: Pick<AmigoNaTela, 'id' | 'nome'>; children: ReactNode }) {
  const { chamada } = useVoz()
  const [escondido, setEscondido] = useState(false)
  const emChamada = chamada.estaEm({ amigo: amigo.id })
  if (!emChamada && escondido) setEscondido(false)
  const rotulo = escondido ? 'Mostrar o chat' : 'Esconder o chat'
  const Seta = escondido ? ChevronUp : ChevronDown
  return (
    <section className={`chat${emChamada ? ' area' : ''}${escondido ? ' escondido' : ''}`} aria-label="Chat de texto">
      {emChamada && (
        <header>
          <MessageSquareText aria-hidden size={18} />
          <h3>Chat de texto</h3>
          <button type="button" className="icone" aria-label={rotulo} title={rotulo} aria-expanded={!escondido} onClick={() => setEscondido(!escondido)}>
            <Seta aria-hidden size={20} />
          </button>
        </header>
      )}
      {/* Escondido, o chat também não marca as mensagens como lidas. */}
      {!escondido && children}
    </section>
  )
}

/** O telefone tocando, por cima de qualquer tela. */
export function ChamadaRecebida({ aoAtender }: { aoAtender: (amigo: string) => void }) {
  const { ligando, chamadas, atender, recusar } = useVoz()
  const amigo = chamadas.find((c) => c.amigo === ligando)?.pessoas.find((p) => p.id === ligando)
  const tocando = amigo !== undefined
  useEffect(() => {
    if (!tocando) return
    const som = new Audio(toque)
    const tocar = () => void som.play().catch(() => {})
    void usarSaida(som).catch(() => {}).then(tocar)
    const repetir = setInterval(tocar, INTERVALO_DO_TOQUE_MS)
    return () => {
      clearInterval(repetir)
      som.pause()
    }
  }, [tocando])
  if (!amigo) return null
  return (
    <section className="chamada-recebida" role="alertdialog" aria-label={`${amigo.nome} está ligando`}>
      <Foto key={amigo.avatar} pessoa={amigo} />
      <p>
        <strong>{amigo.nome}</strong>
        está ligando para você
      </p>
      <button type="button" className="icone recusar" aria-label="Recusar" title="Recusar" onClick={() => recusar(amigo.id)}>
        <PhoneOff aria-hidden size={22} />
      </button>
      <button
        type="button"
        className="icone atender"
        aria-label="Atender"
        title="Atender"
        onClick={() => {
          atender(amigo.id, amigo.nome)
          aoAtender(amigo.id)
        }}
      >
        <Phone aria-hidden size={22} />
      </button>
    </section>
  )
}
