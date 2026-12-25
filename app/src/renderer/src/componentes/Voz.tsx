import { Headphones, HeadphoneOff, Mic, MicOff, Phone, PhoneOff, Signal, Video, VolumeX } from 'lucide-react'
import { useEffect } from 'react'
import type { AmigoNaTela, PessoaNaVoz } from '../../../compartilhado/api'
import toque from '../../../../../Sons/OGG/geral.ogg'
import type { SalaAberta } from '../voz/chamada'
import { useVoz } from '../voz/contexto'
import { usarSaida } from '../voz/aparelhos'
import { Foto } from './ListaAmigos'
import { NomeDaPessoa } from './Verificado'

const INTERVALO_DO_TOQUE_MS = 3_000

/** O microfone, o fone e o botão de desligar, sempre à mão durante uma chamada. */
export function PainelDeVoz({ aoAbrir, soLigado = false }: { aoAbrir: (sala: SalaAberta) => void; soLigado?: boolean }) {
  const { chamada, estado } = useVoz()
  const { sala, situacao, mudo, surdo, atraso } = estado
  if (!sala) {
    if (soLigado) return null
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
        <Signal aria-hidden size={20} />
        <strong role="status">{{ entrando: 'Conectando…', voltando: 'Reconectando…', conectada: 'Voz conectada', parada: '' }[situacao]}</strong>
        <span>
          {sala.nome}
          {atraso !== null && <span title="Tempo de ida e volta até as outras pessoas">{` · ${atraso} ms`}</span>}
        </span>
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
        <Phone aria-hidden size={20} />
      </button>
    </footer>
  )
}

interface PropsPessoas {
  pessoas: PessoaNaVoz[]
  /** Abre a transmissão de alguém. Falta para quem está fora da sala. */
  aoVer?: (pessoa: string) => void
}

/** Quem está em uma sala, na lista de canais. */
export function PessoasNaSala({ pessoas, aoVer }: PropsPessoas) {
  const { estado } = useVoz()
  if (pessoas.length === 0) return null
  return (
    <ul className="na-sala">
      {pessoas.map((p) => (
        <li key={p.id} className={estado.falando.has(p.id) ? 'falando' : undefined}>
          <Foto key={p.avatar} pessoa={p} />
          <span>
            <NomeDaPessoa pessoa={p} />
          </span>
          {p.camera && <Video role="img" aria-label="Com a câmera ligada" size={16} />}
          {p.surdo ? (
            <HeadphoneOff role="img" aria-label="Sem ouvir" size={16} />
          ) : (
            p.mudo && <MicOff role="img" aria-label="Microfone desligado" size={16} />
          )}
          {p.tela && <AoVivo nome={p.nome} aoVer={aoVer && (() => aoVer(p.id))} />}
        </li>
      ))}
    </ul>
  )
}

/** O selo de quem transmite. Dentro da sala, ele abre a transmissão. */
export function AoVivo({ nome, aoVer }: { nome: string; aoVer?: () => void }) {
  if (!aoVer) return <span className="ao-vivo">Ao vivo</span>
  const rotulo = `Ver a transmissão de ${nome}`
  return (
    <button type="button" className="ao-vivo" aria-label={rotulo} title={rotulo} onClick={aoVer}>
      Ao vivo
    </button>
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
        <strong>
          <NomeDaPessoa pessoa={amigo} />
        </strong>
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
