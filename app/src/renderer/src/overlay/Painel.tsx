import {
  Activity,
  Headphones,
  HeadphoneOff,
  Maximize,
  MessageSquareText,
  Mic,
  MicOff,
  Minimize,
  MonitorPlay,
  MonitorUp,
  MonitorX,
  Phone,
  PhoneOff,
  Pin,
  SendHorizontal,
  Settings,
  Signal,
  Trophy,
  Volume2,
  X,
  type LucideIcon
} from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { LETRAS_POR_MENSAGEM } from '../../../compartilhado/api'
import { OPACIDADE_MINIMA, teclasDoAtalho, type EstadoDoOverlay, type Peca, type PedidoDoOverlay, type PessoaNoOverlay } from '../../../compartilhado/overlay'
import { Foto } from '../componentes/ListaAmigos'
import { NomeDaPessoa } from '../componentes/Verificado'
import logo from '../logo-pequena.svg'
import { Medidas, Mensagem, Ondas, Progresso, VideoAoVivo } from './partes'
import { localidade, t } from '../../../compartilhado/idioma'

type Quadro = Peca | 'ajustes'
const QUADROS: { id: Quadro; nome: string; icone: LucideIcon }[] = [
  { id: 'voz', nome: t('Chamada'), icone: Headphones },
  { id: 'chat', nome: 'Chat', icone: MessageSquareText },
  { id: 'transmissao', nome: t('Transmissão'), icone: MonitorPlay },
  { id: 'conquistas', nome: t('Conquistas'), icone: Trophy },
  { id: 'desempenho', nome: t('Desempenho'), icone: Activity },
  { id: 'ajustes', nome: t('Ajustes do overlay'), icone: Settings }
]
const MEDIDAS_NO_GRAFICO = 40

const pedir = (pedido: PedidoDoOverlay) => window.overlay.pedir(pedido)

/** O painel que o atalho abre por cima do jogo, com tudo à mão. */
export function Painel({ estado }: { estado: EstadoDoOverlay }) {
  const { cena, avisos, atalho } = estado
  const [escondidos, setEscondidos] = useState<ReadonlySet<Quadro>>(new Set(['ajustes']))
  const alternar = (quadro: Quadro) =>
    setEscondidos((antes) => {
      const novos = new Set(antes)
      if (!novos.delete(quadro)) novos.add(quadro)
      return novos
    })
  // Escondida, a janela continua viva, e o vídeo só pode ser pedido com ela aberta.
  const visivel = useVisivel()
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && pedir({ tipo: 'fechar' })
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])
  const aceso: Partial<Record<Quadro, boolean>> = {
    voz: cena.sala !== null,
    transmissao: cena.pessoas.some((p) => p.tela && !p.eu)
  }
  const mostra = (quadro: Quadro) => !escondidos.has(quadro)
  return (
    <div className="painel" onPointerDown={(e) => e.target === e.currentTarget && pedir({ tipo: 'fechar' })}>
      <header className="barra-do-painel">
        <img src={logo} alt="" />
        <strong>KYMERA</strong>
        <nav aria-label={t('Quadros')}>
          {QUADROS.map(({ id, nome, icone: Icone }) => (
            <button key={id} type="button" className="icone" aria-label={nome} title={nome} aria-pressed={mostra(id)} onClick={() => alternar(id)}>
              <Icone aria-hidden size={24} />
              {aceso[id] && <span className="ponto" />}
            </button>
          ))}
        </nav>
        <Relogio />
      </header>
      <div className="lado-do-painel">
        {mostra('voz') && <Chamada estado={estado} />}
        {mostra('conquistas') && <Conquistas estado={estado} />}
      </div>
      <div className="lado-do-painel direita">
        {mostra('transmissao') && visivel && <Transmissao estado={estado} />}
        {mostra('chat') && <Chat estado={estado} />}
      </div>
      <div className="meio-do-painel">
        {cena.ligando && (
          <section className="cartao-do-jogo" role="alertdialog" aria-label={t('{nome} está ligando', { nome: cena.ligando.nome })}>
            <strong>{cena.ligando.nome}</strong>
            <p>{t('está ligando para você')}</p>
            <div className="acoes">
              <button type="button" className="secundario" onClick={() => pedir({ tipo: 'recusar' })}>
                {t('Recusar')}
              </button>
              <button type="button" className="principal" onClick={() => pedir({ tipo: 'atender' })}>
                <Phone aria-hidden size={18} />
                {t('Atender')}
              </button>
            </div>
          </section>
        )}
        {avisos.map((a) => (
          <section key={a.id} className="cartao-do-jogo" aria-label={a.titulo}>
            <strong>{a.titulo}</strong>
            <p>{a.texto}</p>
            <div className="acoes">
              <button type="button" className="secundario" onClick={() => pedir({ tipo: 'aviso', id: a.id, fazer: false })}>
                {t('Dispensar')}
              </button>
              {a.acao && (
                <button type="button" className="principal" onClick={() => pedir({ tipo: 'aviso', id: a.id, fazer: true })}>
                  {a.acao}
                </button>
              )}
            </div>
          </section>
        ))}
        {mostra('ajustes') && <Ajustes estado={estado} />}
      </div>
      <footer>
        {mostra('desempenho') && <Medicao estado={estado} />}
        <p className="fechar-painel">
          {teclasDoAtalho(atalho).map((t, i) => (
            <span key={t}>
              {i > 0 && ' + '}
              <kbd>{t}</kbd>
            </span>
          ))}
          <button type="button" onClick={() => pedir({ tipo: 'fechar' })}>
            {t('Fechar overlay')}
          </button>
        </p>
      </footer>
    </div>
  )
}

function useVisivel(): boolean {
  const [visivel, setVisivel] = useState(!document.hidden)
  useEffect(() => {
    const mudar = () => setVisivel(!document.hidden)
    document.addEventListener('visibilitychange', mudar)
    return () => document.removeEventListener('visibilitychange', mudar)
  }, [])
  return visivel
}

function Relogio() {
  const [agora, setAgora] = useState(() => new Date())
  useEffect(() => {
    const relogio = setInterval(() => setAgora(new Date()), 1_000)
    return () => clearInterval(relogio)
  }, [])
  return <time>{agora.toLocaleTimeString(localidade(), { hour: '2-digit', minute: '2-digit' })}</time>
}

function Fixar({ peca, estado }: { peca: Peca; estado: EstadoDoOverlay }) {
  const fixada = estado.ajustes.fixadas[peca]
  const rotulo = fixada ? t('Não deixar no jogo') : t('Deixar no jogo')
  return (
    <button type="button" className="icone fixar" aria-label={t('Fixar no jogo')} title={rotulo} aria-pressed={fixada} onClick={() => pedir({ tipo: 'fixar', peca, fixada: !fixada })}>
      <Pin aria-hidden size={19} />
    </button>
  )
}

interface PropsQuadro {
  peca: Peca
  estado: EstadoDoOverlay
  titulo: string
  detalhe?: string | null
  icone: ReactNode
  mais?: ReactNode
  className?: string
  children: ReactNode
}

function QuadroFixavel({ peca, estado, titulo, detalhe, icone, mais, className = '', children }: PropsQuadro) {
  return (
    <section className={`bloco-do-painel ${className}`} aria-label={titulo}>
      <header>
        {icone}
        <div>
          <h2 title={titulo}>{titulo}</h2>
          {detalhe && <p>{detalhe}</p>}
        </div>
        {mais}
        <Fixar peca={peca} estado={estado} />
      </header>
      {children}
    </section>
  )
}

const SITUACOES = { entrando: t('Conectando…'), voltando: t('Reconectando…'), conectada: null } as const

function Chamada({ estado }: { estado: EstadoDoOverlay }) {
  const { sala, pessoas } = estado.cena
  if (!sala) {
    return (
      <QuadroFixavel peca="voz" estado={estado} titulo={t('Chamada')} icone={<Headphones aria-hidden size={22} />}>
        <p className="nada">{t('Nenhuma sala aberta. Entre em uma pelo Kymera, e ela aparece aqui.')}</p>
      </QuadroFixavel>
    )
  }
  const { mudo, surdo, transmitindo } = sala
  return (
    <QuadroFixavel
      peca="voz"
      estado={estado}
      titulo={sala.nome}
      detalhe={SITUACOES[sala.situacao] ?? sala.detalhe}
      icone={<Signal aria-hidden size={22} className="verde" />}
    >
      <ul className="na-chamada">
        {pessoas.map((p) => (
          <Presente key={p.id} pessoa={p} />
        ))}
      </ul>
      <div className="controles">
        <Controle nome={t('Microfone')} titulo={mudo ? t('Ligar o microfone') : t('Desligar o microfone')} ligado={!mudo} icone={mudo ? MicOff : Mic} aoClicar={() => pedir({ tipo: 'microfone' })} />
        <Controle nome={t('Som da chamada')} titulo={surdo ? t('Voltar a ouvir') : t('Parar de ouvir')} ligado={!surdo} icone={surdo ? HeadphoneOff : Headphones} aoClicar={() => pedir({ tipo: 'fone' })} />
        <Controle
          nome={t('Transmitir a tela')}
          titulo={transmitindo ? t('Parar de transmitir') : t('Escolher a tela no Kymera')}
          ligado={transmitindo}
          icone={transmitindo ? MonitorX : MonitorUp}
          aoClicar={() => pedir({ tipo: transmitindo ? 'parar-tela' : 'transmitir' })}
        />
        <button type="button" className="icone controle desligar" aria-label={t('Sair da chamada')} title={t('Sair da chamada')} onClick={() => pedir({ tipo: 'sair' })}>
          <PhoneOff aria-hidden size={22} />
        </button>
      </div>
    </QuadroFixavel>
  )
}

function Controle({ nome, titulo, ligado, icone: Icone, aoClicar }: { nome: string; titulo: string; ligado: boolean; icone: LucideIcon; aoClicar: () => void }) {
  return (
    <button type="button" className="icone controle" aria-label={nome} title={titulo} aria-pressed={ligado} onClick={aoClicar}>
      <Icone aria-hidden size={22} />
    </button>
  )
}

function Presente({ pessoa }: { pessoa: PessoaNoOverlay }) {
  const { nome, eu, mudo, surdo, falando } = pessoa
  const Icone = surdo ? HeadphoneOff : mudo ? MicOff : Mic
  return (
    <li className={falando ? 'falando' : undefined}>
      <Foto key={pessoa.avatar} pessoa={pessoa} />
      <span className="nome">
        {nome}
        {eu && t(' (você)')}
      </span>
      {falando && <Ondas />}
      <Icone role="img" aria-label={surdo ? t('Sem ouvir') : mudo ? t('Microfone desligado') : t('Microfone ligado')} size={20} />
    </li>
  )
}

function Conquistas({ estado }: { estado: EstadoDoOverlay }) {
  const { jogo, conquistas } = estado.cena
  return (
    <QuadroFixavel peca="conquistas" estado={estado} titulo={t('Conquistas')} detalhe={jogo?.nome} icone={<Trophy aria-hidden size={22} className="ouro" />}>
      {jogo?.conquistas ? (
        <>
          <Progresso {...jogo.conquistas} />
          {conquistas.length > 0 && (
            <ul className="ultimas" aria-label={t('Últimas conquistas')}>
              {conquistas.map((c) => (
                <li key={c.nome} title={c.nome}>
                  {c.icone ? <img src={c.icone} alt={c.nome} /> : <Trophy role="img" aria-label={c.nome} size={28} />}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p className="nada">{jogo ? t('O Kymera não tem as conquistas deste jogo.') : t('Abra um jogo para ver as conquistas dele.')}</p>
      )}
    </QuadroFixavel>
  )
}

function Transmissao({ estado }: { estado: EstadoDoOverlay }) {
  const [grande, setGrande] = useState(false)
  const transmitem = estado.cena.pessoas.filter((p) => p.tela && !p.eu)
  const vendo = transmitem.find((p) => p.vendo)
  if (!vendo) {
    return (
      <QuadroFixavel peca="transmissao" estado={estado} titulo={t('Transmissão')} icone={<MonitorPlay aria-hidden size={22} />}>
        {transmitem.length === 0 && <p className="nada">{t('Ninguém está transmitindo na chamada.')}</p>}
        {transmitem.map((p) => (
          <div key={p.id} className="para-assistir">
            <span>
              <NomeDaPessoa pessoa={p} />
            </span>
            <button type="button" className="principal" onClick={() => pedir({ tipo: 'assistir', pessoa: p.id })}>
              {t('Assistir')}
            </button>
          </div>
        ))}
      </QuadroFixavel>
    )
  }
  const TamanhoDoVideo = grande ? Minimize : Maximize
  return (
    <QuadroFixavel
      peca="transmissao"
      estado={estado}
      className={grande ? 'grande' : ''}
      titulo={vendo.nome}
      icone={<Foto key={vendo.avatar} pessoa={vendo} />}
      mais={
        <>
          <span className="ao-vivo">{t('AO VIVO')}</span>
          <button type="button" className="icone" aria-label={t('Parar de ver {nome}', { nome: vendo.nome })} title={t('Parar de ver')} onClick={() => pedir({ tipo: 'parar-de-assistir', pessoa: vendo.id })}>
            <X aria-hidden size={19} />
          </button>
        </>
      }
    >
      <VideoAoVivo key={vendo.id} pessoa={vendo.id} nome={vendo.nome} />
      <div className="som">
        <Volume2 aria-hidden size={20} />
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={vendo.volume}
          aria-label={t('Volume da transmissão')}
          onChange={(e) => pedir({ tipo: 'volume', pessoa: vendo.id, volume: Number(e.target.value) })}
        />
        <button type="button" className="icone" aria-label={grande ? t('Diminuir o vídeo') : t('Aumentar o vídeo')} title={grande ? t('Diminuir') : t('Aumentar')} onClick={() => setGrande(!grande)}>
          <TamanhoDoVideo aria-hidden size={20} />
        </button>
      </div>
    </QuadroFixavel>
  )
}

function Chat({ estado }: { estado: EstadoDoOverlay }) {
  const { lugares, aberto, mensagens, erro, devolvido } = estado.cena.chat
  const [texto, setTexto] = useState('')
  const fim = useRef<HTMLUListElement>(null)
  const ultima = mensagens.at(-1)?.id
  useEffect(() => {
    if (fim.current) fim.current.scrollTop = fim.current.scrollHeight
  }, [ultima, aberto])
  useEffect(() => {
    if (devolvido) setTexto((atual) => atual || devolvido)
  }, [devolvido])
  const enviar = (evento: FormEvent) => {
    evento.preventDefault()
    const limpo = texto.trim()
    if (!limpo) return
    pedir({ tipo: 'enviar', texto: limpo })
    setTexto('')
  }
  return (
    <QuadroFixavel peca="chat" estado={estado} titulo="Chat" icone={<MessageSquareText aria-hidden size={22} />}>
      {aberto === null ? (
        <p className="nada">{t('Nenhuma conversa ainda. Escreva para um amigo pelo Kymera, e ela aparece aqui.')}</p>
      ) : (
        <>
          <select aria-label={t('Conversa')} value={aberto} onChange={(e) => pedir({ tipo: 'abrir-chat', chat: e.target.value })}>
            {lugares.map((l) => (
              <option key={l.id} value={l.id}>
                {l.nome}
              </option>
            ))}
          </select>
          <ul className="mensagens-do-painel" ref={fim} role="log" aria-label={t('Mensagens')} tabIndex={0}>
            {mensagens.map((m) => (
              <Mensagem key={m.id} mensagem={m} />
            ))}
          </ul>
          {erro && (
            <p className="erro" role="alert">
              {erro}
            </p>
          )}
          <form onSubmit={enviar}>
            <input value={texto} maxLength={LETRAS_POR_MENSAGEM} placeholder={t('Enviar mensagem')} aria-label={t('Mensagem')} onChange={(e) => setTexto(e.target.value)} />
            <button type="submit" className="icone" aria-label={t('Enviar')} disabled={!texto.trim()}>
              <SendHorizontal aria-hidden size={20} />
            </button>
          </form>
        </>
      )}
    </QuadroFixavel>
  )
}

function Medicao({ estado }: { estado: EstadoDoOverlay }) {
  const { desempenho } = estado
  const atual = useRef(desempenho)
  atual.current = desempenho
  const [historico, setHistorico] = useState<number[]>([])
  useEffect(() => {
    const anotar = () => {
      const uso = atual.current.gpu ?? atual.current.cpu
      if (uso !== null) setHistorico((h) => [...h, uso].slice(-MEDIDAS_NO_GRAFICO))
    }
    anotar()
    const relogio = setInterval(anotar, 2_000)
    return () => clearInterval(relogio)
  }, [])
  const passo = 120 / (MEDIDAS_NO_GRAFICO - 1)
  return (
    <section className="medicao" aria-label={t('Desempenho')}>
      {desempenho.cpu === null ? (
        <p>{t('Medindo…')}</p>
      ) : (
        <>
          <svg viewBox="0 0 120 32" aria-hidden>
            <polyline points={historico.map((uso, i) => `${i * passo},${30 - uso * 0.28}`).join(' ')} />
          </svg>
          <Medidas desempenho={desempenho} />
        </>
      )}
      <Fixar peca="desempenho" estado={estado} />
    </section>
  )
}

function Ajustes({ estado }: { estado: EstadoDoOverlay }) {
  const { opacidade, ocultarMensagens } = estado.ajustes
  return (
    <section className="cartao-do-jogo" aria-label={t('Ajustes do overlay')}>
      <strong>{t('Ajustes do overlay')}</strong>
      <label className="campo">
        {t('Opacidade do que fica no jogo: {quantos}%', { quantos: Math.round(opacidade * 100) })}
        <input type="range" min={OPACIDADE_MINIMA} max={1} step={0.05} value={opacidade} onChange={(e) => pedir({ tipo: 'opacidade', opacidade: Number(e.target.value) })} />
      </label>
      <label className="marcar">
        <input type="checkbox" checked={ocultarMensagens} onChange={(e) => pedir({ tipo: 'ocultar-mensagens', ocultar: e.target.checked })} />
        {t('Ocultar prévias de mensagens')}
      </label>
      <p className="dica">{t('As posições e o atalho ficam nas Configurações do Kymera.')}</p>
    </section>
  )
}
