import { Camera, CameraOff, Headphones, HeadphoneOff, Mic, MicOff, MonitorPlay, MonitorUp, MonitorX, Phone, PhoneOff, Volume2, VolumeX, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { AmigoNaTela, PessoaNaVoz, Sala } from '../../../compartilhado/api'
import toque from '../../../../../Sons/OGG/geral.ogg'
import { contar } from '../formato'
import type { SalaAberta } from '../voz/chamada'
import { useVoz } from '../voz/contexto'
import { usarSaida } from '../voz/aparelhos'
import { ipOculto } from '../voz/ip'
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

/** A sala por dentro: as telas, as pessoas e o botão de entrar. */
export function SalaDeVoz({ sala, pessoas }: PropsSala) {
  const { chamada, estado, disponivel, escolherTela } = useVoz()
  const dentro = chamada.estaEm(sala.onde)
  const presentes = dentro && estado.pessoas.length > 0 ? estado.pessoas : pessoas
  return (
    <div className="sala-de-voz">
      {dentro && <Telas pessoas={presentes} />}
      {dentro && estado.comCamera && estado.minhaTela && (
        <figure className="tela minha">
          <Video imagem={estado.minhaTela} rotulo="Sua câmera" espelho />
        </figure>
      )}
      {presentes.length > 0 ? (
        <ul className="presentes">
          {presentes.map((p) => (
            <li key={p.id} className={estado.falando.has(p.id) ? 'falando' : undefined}>
              <Foto key={p.avatar} pessoa={p} />
              <strong>{p.nome}</strong>
              <span>
                <Situacao pessoa={p} />
              </span>
              {dentro && estado.ligando.has(p.id) && <small>Conectando…</small>}
              {dentro && p.tela && !p.eu && !estado.telas.has(p.id) && (
                <button type="button" className="secundario" onClick={() => chamada.assistir(p.id)}>
                  <MonitorPlay aria-hidden size={18} />
                  Assistir
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>Ninguém na sala ainda.</p>
      )}
      {dentro && 'amigo' in sala.onde && !presentes.some((p) => !p.eu) && <p role="status">Esperando {sala.nome}…</p>}
      <div className="acoes">
        {!dentro && (
          <button type="button" className="principal" disabled={!disponivel} onClick={() => void chamada.entrar(sala)}>
            <Volume2 aria-hidden size={18} />
            Entrar na sala
          </button>
        )}
        {dentro && estado.minhaTela && (
          <button type="button" className="secundario" onClick={() => void chamada.pararTela()}>
            {estado.comCamera ? <CameraOff aria-hidden size={18} /> : <MonitorX aria-hidden size={18} />}
            {estado.comCamera ? 'Desligar a câmera' : 'Parar de transmitir'}
          </button>
        )}
        {dentro && !estado.minhaTela && (
          <button
            type="button"
            className="secundario"
            disabled={estado.situacao !== 'conectada'}
            onClick={() => void chamada.ligarCamera()}
          >
            <Camera aria-hidden size={18} />
            Ligar a câmera
          </button>
        )}
        {dentro && !estado.minhaTela && (
          <button type="button" className="secundario" disabled={estado.situacao !== 'conectada'} onClick={escolherTela}>
            <MonitorUp aria-hidden size={18} />
            Transmitir a tela
          </button>
        )}
        {dentro && (
          <button type="button" className="perigo" onClick={() => void chamada.sair()}>
            <PhoneOff aria-hidden size={18} />
            Sair
          </button>
        )}
      </div>
      {disponivel && !dentro && !ipOculto() && (
        <p>Quem estiver na sala pode ver o seu IP. Dá para ocultar nas Configurações.</p>
      )}
      {!disponivel && <p>As chamadas ainda não estão ligadas no Kymera.</p>}
      {!dentro && presentes.length > 0 && <p>{contar(presentes.length, 'pessoa conversando', 'pessoas conversando')}. Cabem 8.</p>}
    </div>
  )
}

function Telas({ pessoas }: { pessoas: PessoaNaVoz[] }) {
  const { chamada, estado } = useVoz()
  return [...estado.telas].map(([id, imagem]) => {
    const nome = pessoas.find((p) => p.id === id)?.nome ?? ''
    return (
      <figure key={id} className="tela">
        {imagem ? <Video imagem={imagem} rotulo={`Vídeo de ${nome}`} /> : <p role="status">Abrindo o vídeo de {nome}…</p>}
        <button type="button" className="icone" aria-label={`Parar de ver ${nome}`} title="Parar de ver" onClick={() => chamada.pararDeAssistir(id)}>
          <X aria-hidden size={20} />
        </button>
      </figure>
    )
  })
}

function Video({ imagem, rotulo, espelho }: { imagem: MediaStream; rotulo: string; espelho?: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    video.current!.srcObject = imagem
  }, [imagem])
  return (
    <video
      ref={video}
      autoPlay
      playsInline
      muted
      className={espelho ? 'espelho' : undefined}
      aria-label={rotulo}
      title="Clique duas vezes para ocupar a tela toda"
      onDoubleClick={() => void (document.fullscreenElement ? document.exitFullscreen() : video.current?.requestFullscreen())}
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
