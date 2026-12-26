import { Headphones, HeadphoneOff, Mic, MicOff, Phone, PhoneOff, Signal, Video, VolumeX } from 'lucide-react'
import { useEffect } from 'react'
import type { AmigoNaTela, PessoaNaVoz } from '../../../compartilhado/api'
import type { SalaAberta } from '../voz/chamada'
import { useVoz } from '../voz/contexto'
import { tocarLigacao } from '../voz/sons'
import { Foto } from './ListaAmigos'
import { NomeDaPessoa } from './Verificado'
import { t } from '../../../compartilhado/idioma'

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
          <strong>{t('Voz desconectada')}</strong>
          {t('Nenhuma sala aberta')}
        </p>
      </footer>
    )
  }
  return (
    <footer className="voz ligada">
      <button type="button" className="sala" title={t('Abrir {nome}', { nome: sala.nome })} onClick={() => aoAbrir(sala)}>
        <Signal aria-hidden size={20} />
        <strong role="status">{{ entrando: t('Conectando…'), voltando: t('Reconectando…'), conectada: t('Voz conectada'), parada: '' }[situacao]}</strong>
        <span>
          {sala.nome}
          {atraso !== null && <span title={t('Tempo de ida e volta até as outras pessoas')}>{` · ${atraso} ms`}</span>}
        </span>
      </button>
      <button
        type="button"
        className="icone"
        aria-label={t('Microfone')}
        aria-pressed={!mudo}
        title={mudo ? t('Ligar o microfone') : t('Desligar o microfone')}
        onClick={() => chamada.mudarMicrofone()}
      >
        {mudo ? <MicOff aria-hidden size={20} /> : <Mic aria-hidden size={20} />}
      </button>
      <button
        type="button"
        className="icone"
        aria-label={t('Som da chamada')}
        aria-pressed={!surdo}
        title={surdo ? t('Voltar a ouvir') : t('Parar de ouvir')}
        onClick={() => chamada.mudarFone()}
      >
        {surdo ? <HeadphoneOff aria-hidden size={20} /> : <Headphones aria-hidden size={20} />}
      </button>
      <button type="button" className="icone desligar" aria-label={t('Sair da chamada')} title={t('Sair da chamada')} onClick={() => void chamada.sair()}>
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
          {p.camera && <Video role="img" aria-label={t('Com a câmera ligada')} size={16} />}
          {p.surdo ? (
            <HeadphoneOff role="img" aria-label={t('Sem ouvir')} size={16} />
          ) : (
            p.mudo && <MicOff role="img" aria-label={t('Microfone desligado')} size={16} />
          )}
          {p.tela && <AoVivo nome={p.nome} aoVer={aoVer && (() => aoVer(p.id))} />}
        </li>
      ))}
    </ul>
  )
}

/** O selo de quem transmite. Dentro da sala, ele abre a transmissão. */
export function AoVivo({ nome, aoVer }: { nome: string; aoVer?: () => void }) {
  if (!aoVer) return <span className="ao-vivo">{t('Ao vivo')}</span>
  const rotulo = t('Ver a transmissão de {nome}', { nome })
  return (
    <button type="button" className="ao-vivo" aria-label={rotulo} title={rotulo} onClick={aoVer}>
      {t('Ao vivo')}
    </button>
  )
}

/** Liga para o amigo, ou entra na chamada em que ele já está. */
export function BotaoLigar({ amigo }: { amigo: Pick<AmigoNaTela, 'id' | 'nome'> }) {
  const { chamada, disponivel } = useVoz()
  if (!disponivel || chamada.estaEm({ amigo: amigo.id })) return null
  const rotulo = t('Ligar para {nome}', { nome: amigo.nome })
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

interface PropsDaLigacao {
  aoAtender: (amigo: string) => void
  /** O aparelho está no modo silencioso. Falta no computador, que não tem um. */
  silencioso?: () => Promise<boolean>
}

/** O telefone tocando, por cima de qualquer tela. */
export function ChamadaRecebida({ aoAtender, silencioso }: PropsDaLigacao) {
  const { ligando, chamadas, atender, recusar } = useVoz()
  const amigo = chamadas.find((c) => c.amigo === ligando)?.pessoas.find((p) => p.id === ligando)
  const tocando = amigo !== undefined
  useEffect(() => {
    if (!tocando) return
    let vale = true
    let parar = () => {}
    const ver = silencioso ? silencioso().catch(() => false) : Promise.resolve(false)
    void ver.then((quieto) => {
      if (vale && !quieto) parar = tocarLigacao()
    })
    return () => {
      vale = false
      parar()
    }
  }, [tocando])
  if (!amigo) return null
  return (
    <section className="chamada-recebida" role="alertdialog" aria-label={t('{nome} está ligando', { nome: amigo.nome })}>
      <Foto key={amigo.avatar} pessoa={amigo} />
      <p>
        <strong>
          <NomeDaPessoa pessoa={amigo} />
        </strong>
        {t('está ligando para você')}
      </p>
      <button type="button" className="icone recusar" aria-label={t('Recusar')} title={t('Recusar')} onClick={() => recusar(amigo.id)}>
        <PhoneOff aria-hidden size={22} />
      </button>
      <button
        type="button"
        className="icone atender"
        aria-label={t('Atender')}
        title={t('Atender')}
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
