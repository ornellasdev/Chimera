import { useEffect, useRef, useState } from 'react'
import type { Desempenho, Lugar, MensagemNoOverlay } from '../../../compartilhado/overlay'
import { Foto } from '../componentes/ListaAmigos'
import { NomeDaPessoa } from '../componentes/Verificado'
import { formatarHora } from '../mensagens'
import { caminhosProntos } from './espelho'
import { t } from '../../../compartilhado/idioma'

/** Encosta a peça na borda, sem ela passar do fim da tela. */
export const posicao = ({ x, y }: Lugar) => ({
  left: `${x * 100}%`,
  top: `${y * 100}%`,
  translate: `${x * -100}% ${y * -100}%`
})

export function Ondas() {
  return (
    <span className="ondas" role="img" aria-label={t('Falando')}>
      {[0, 1, 2, 3, 4].map((i) => (
        <i key={i} />
      ))}
    </span>
  )
}

/** A tela que a pessoa está vendo na chamada. O som continua saindo pelo Kymera. */
export function VideoAoVivo({ pessoa, nome }: { pessoa: string; nome: string }) {
  const video = useRef<HTMLVideoElement>(null)
  const [chegou, setChegou] = useState(false)
  useEffect(() => {
    const vez = crypto.randomUUID()
    const pc = new RTCPeerConnection()
    pc.ontrack = ({ track }) => {
      if (video.current) video.current.srcObject = new MediaStream([track])
    }
    const responder = async (sdp: string) => {
      await pc.setRemoteDescription({ type: 'offer', sdp })
      await pc.setLocalDescription()
      await caminhosProntos(pc)
      if (pc.signalingState !== 'closed') window.overlay.pedir({ tipo: 'sinal', sinal: { tipo: 'resposta', vez, sdp: pc.localDescription!.sdp } })
    }
    const cancelar = window.overlay.aoReceberSinal((sinal) => {
      if (sinal.tipo === 'oferta' && sinal.vez === vez) void responder(sinal.sdp).catch((erro) => console.error('Vídeo:', erro))
    })
    window.overlay.pedir({ tipo: 'sinal', sinal: { tipo: 'pedir', pessoa, vez } })
    return () => {
      cancelar()
      pc.close()
      window.overlay.pedir({ tipo: 'sinal', sinal: { tipo: 'largar', vez } })
    }
  }, [pessoa])
  return (
    <div className="video">
      <video ref={video} autoPlay playsInline muted aria-label={t('Vídeo de {nome}', { nome })} onPlaying={() => setChegou(true)} />
      {!chegou && <p role="status">{t('Abrindo o vídeo…')}</p>}
    </div>
  )
}

const MEDIDAS = [
  { nome: 'FPS', campo: 'fps', unidade: '' },
  { nome: 'GPU', campo: 'gpu', unidade: '%' },
  { nome: 'CPU', campo: 'cpu', unidade: '%' },
  { nome: t('Placa de vídeo'), campo: 'temperatura', unidade: ' °C' }
] as const

const TITULOS: Partial<Record<keyof Desempenho, string>> = { fps: t('Quadros por segundo'), temperatura: t('Temperatura da placa de vídeo') }

/** Só o que o computador informa. */
export function Medidas({ desempenho }: { desempenho: Desempenho }) {
  return (
    <ul className="medidas">
      {MEDIDAS.map(
        ({ nome, campo, unidade }) =>
          desempenho[campo] !== null && (
            <li key={campo} title={TITULOS[campo] ?? t('Uso de {nome}', { nome })}>
              {campo !== 'temperatura' && `${nome} `}
              <strong>
                {desempenho[campo]}
                {unidade}
              </strong>
            </li>
          )
      )}
    </ul>
  )
}

export function Mensagem({ mensagem: { autor, texto, em }, oculta }: { mensagem: MensagemNoOverlay; oculta?: boolean }) {
  return (
    <li>
      <Foto key={autor.avatar} pessoa={autor} />
      <div>
        <strong>
          <NomeDaPessoa pessoa={autor} />
        </strong>{' '}
        <time dateTime={em}>{formatarHora(em)}</time>
        <p className={oculta ? 'oculta' : undefined}>{oculta ? t('Mensagem oculta') : texto}</p>
      </div>
    </li>
  )
}

export function Progresso({ feitas, total }: { feitas: number; total: number }) {
  return (
    <>
      <p className="contagem">
        <span>
          {t('{feitas} de {total}', { feitas, total })}
        </span>
        <span>{Math.floor((feitas / Math.max(total, 1)) * 100)}%</span>
      </p>
      <progress value={feitas} max={Math.max(total, 1)} aria-label={t('Conquistas feitas')} />
    </>
  )
}
