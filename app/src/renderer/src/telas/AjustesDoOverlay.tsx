import { Activity, Check, Gauge, MessageSquareText, MonitorPlay, Move, ShieldCheck, Trophy, Users, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { JogoNaTela } from '../../../compartilhado/api'
import {
  ajustesDoJogo,
  lerTeclas,
  OPACIDADE_MINIMA,
  PECAS,
  teclasDoAtalho,
  type AjustesDoOverlay as Ajustes,
  type ConfigDoOverlay,
  type Lugar,
  type OverlayNaTela,
  type Peca
} from '../../../compartilhado/overlay'
import { posicao } from '../overlay/partes'

const NOMES: Record<Peca, { nome: string; icone: LucideIcon }> = {
  desempenho: { nome: 'Desempenho', icone: Activity },
  voz: { nome: 'Quem está falando', icone: Users },
  transmissao: { nome: 'Transmissão flutuante', icone: MonitorPlay },
  chat: { nome: 'Chat', icone: MessageSquareText },
  conquistas: { nome: 'Conquistas', icone: Trophy }
}
const PASSO = 0.05
const TODOS = ''

const limitar = (n: number) => Math.min(1, Math.max(0, n))

interface Props {
  jogos: JogoNaTela[]
  aoFalhar: (erro: string) => void
}

export function AjustesDoOverlay({ jogos, aoFalhar }: Props) {
  const [overlay, setOverlay] = useState<OverlayNaTela | null>(null)
  /** O que a pessoa mudou e ainda não salvou. */
  const [rascunho, setRascunho] = useState<ConfigDoOverlay | null>(null)
  const [jogo, setJogo] = useState<string>(() => jogos.find((j) => j.rodando)?.id ?? TODOS)
  useEffect(() => {
    const cancelar = window.kymera.aoMudarOverlay(setOverlay)
    void window.kymera.overlay.ver().then(setOverlay)
    return cancelar
  }, [])
  if (!overlay) return null

  const config = rascunho ?? overlay.config
  const doJogo = jogo === TODOS ? null : jogo
  const ajustes = ajustesDoJogo(config, doJogo)
  const { arte = null } = jogos.find((j) => j.id === jogo) ?? {}
  const mudar = (mudanca: Partial<ConfigDoOverlay>) => setRascunho({ ...config, ...mudanca })
  const ajustar = (mudanca: Partial<Ajustes>) => {
    const novos = { ...ajustes, ...mudanca }
    mudar(doJogo ? { jogos: { ...config.jogos, [doJogo]: novos } } : { geral: novos })
  }
  const usarOGeral = () => {
    const { [jogo]: _, ...outros } = config.jogos
    mudar({ jogos: outros })
  }
  const salvar = async () => {
    const resultado = await window.kymera.overlay.guardar(config)
    setRascunho(null)
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  const experimentar = async () => {
    const resultado = await window.kymera.overlay.experimentar()
    if (!resultado.ok) aoFalhar(resultado.erro)
  }

  return (
    <div className="ajustes-do-overlay">
      <header>
        <h1>Overlay</h1>
        <Chave nome="Overlay" ligada={config.ligado} aoMudar={(ligado) => mudar({ ligado })} />
        <label className="perfil-do-jogo">
          Perfil do jogo
          <select value={jogo} onChange={(e) => setJogo(e.target.value)}>
            <option value={TODOS}>Todos os jogos</option>
            {jogos
              .filter((j) => j.instalado)
              .map((j) => (
                <option key={j.id} value={j.id}>
                  {j.nome}
                  {config.jogos[j.id] ? ' (próprio)' : ''}
                </option>
              ))}
          </select>
        </label>
      </header>
      {overlay.indisponivel && <p className="erro">Este sistema não deixa o Kymera ficar por cima dos jogos, porque falta o XWayland.</p>}
      <div className="lados">
        <section aria-labelledby="previa-do-overlay">
          <h2 id="previa-do-overlay">Prévia no jogo</h2>
          <Previa ajustes={ajustes} arte={arte} aoMover={(peca, lugar) => ajustar({ lugares: { ...ajustes.lugares, [peca]: lugar } })} />
          <p className="nota">
            <Move aria-hidden size={18} />
            Arraste os elementos para reposicionar, ou use as setas do teclado.
          </p>
          <Atalho atalho={config.atalho} aoMudar={(atalho) => mudar({ atalho })} />
          {overlay.atalhoOcupado && !rascunho && (
            <p className="erro" role="alert">
              Outro programa já usa esse atalho. Escolha outro.
            </p>
          )}
          <label className="linha">
            Opacidade
            <input type="range" min={OPACIDADE_MINIMA} max={1} step={0.05} value={ajustes.opacidade} onChange={(e) => ajustar({ opacidade: Number(e.target.value) })} />
            <output>{Math.round(ajustes.opacidade * 100)}%</output>
          </label>
          {overlay.fps && <Fps fps={overlay.fps} ligado={ajustes.fps} steam={!doJogo || doJogo.startsWith('steam:')} aoMudar={(fps) => ajustar({ fps })} />}
        </section>
        <section aria-labelledby="fixados-no-jogo">
          <h2 id="fixados-no-jogo">Fixados no jogo</h2>
          {PECAS.map((peca) => {
            const { nome, icone: Icone } = NOMES[peca]
            return (
              <div key={peca} className="linha">
                <Icone aria-hidden size={22} />
                <span>{nome}</span>
                <Chave nome={nome} ligada={ajustes.fixadas[peca]} aoMudar={(fixada) => ajustar({ fixadas: { ...ajustes.fixadas, [peca]: fixada } })} />
              </div>
            )
          })}
          <h2>Privacidade</h2>
          <div className="linha">
            <ShieldCheck aria-hidden size={22} />
            <span>Ocultar prévias de mensagens</span>
            <Chave nome="Ocultar prévias de mensagens" ligada={ajustes.ocultarMensagens} aoMudar={(ocultarMensagens) => ajustar({ ocultarMensagens })} />
          </div>
          {doJogo && config.jogos[doJogo] && (
            <button type="button" className="secundario" onClick={usarOGeral}>
              Usar os ajustes de todos os jogos
            </button>
          )}
        </section>
      </div>
      <p className="nota">
        O overlay é uma janela por cima do jogo e não mexe nele{overlay.fps && ', a não ser com os FPS ligados'}.
        {navigator.userAgent.includes('Windows') &&
          ' Ele não aparece sobre jogos em tela cheia exclusiva: escolha “janela sem bordas” nas opções do jogo.'}
        {overlay.wayland &&
          ' No Wayland, o atalho chega ao Kymera nos jogos que usam o X11, como quase todos os do Proton. Para os outros, crie nas configurações do sistema um atalho para o comando “kymera --overlay”.'}
      </p>
      <footer>
        <button type="button" className="secundario" disabled={rascunho !== null || !overlay.config.ligado || overlay.indisponivel} onClick={() => void experimentar()}>
          Experimentar agora
        </button>
        <button type="button" className="secundario" disabled={!rascunho} onClick={() => setRascunho(null)}>
          Cancelar
        </button>
        <button type="button" className="principal" disabled={!rascunho} onClick={() => void salvar()}>
          <Check aria-hidden size={18} />
          Salvar alterações
        </button>
      </footer>
    </div>
  )
}

function Chave({ nome, ligada, aoMudar }: { nome: string; ligada: boolean; aoMudar: (ligada: boolean) => void }) {
  return <input type="checkbox" role="switch" className="chave" aria-label={nome} checked={ligada} onChange={(e) => aoMudar(e.target.checked)} />
}

function Fps({ fps, ligado, steam, aoMudar }: { fps: NonNullable<OverlayNaTela['fps']>; ligado: boolean; steam: boolean; aoMudar: (ligado: boolean) => void }) {
  const [copiado, setCopiado] = useState(false)
  const copiar = async () => {
    await window.kymera.copiarTexto(fps.opcoesDaSteam)
    setCopiado(true)
  }
  return (
    <>
      <h2>FPS</h2>
      <div className="linha">
        <Gauge aria-hidden size={22} />
        <span>Contar os FPS com o MangoHud</span>
        <Chave nome="Contar os FPS com o MangoHud" ligada={ligado} aoMudar={aoMudar} />
      </div>
      {!fps.instalado && <p className="nota">O MangoHud não está neste computador. Instale o pacote “mangohud” do seu sistema.</p>}
      <p className="nota">
        O MangoHud entra no jogo para contar os quadros. Em jogos online com anti-trapaça, isso pode bloquear a sua conta. Para ligar em um jogo só, escolha-o em “Perfil do jogo”. A mudança vale na próxima vez que o jogo abrir.
      </p>
      {ligado && steam && (
        <div className="opcoes-da-steam">
          <p>Nos jogos da Steam, cole isto em Propriedades, Geral, Opções de inicialização:</p>
          <code>{fps.opcoesDaSteam}</code>
          <button type="button" className="secundario" onClick={() => void copiar()}>
            {copiado ? 'Copiado' : 'Copiar'}
          </button>
        </div>
      )}
    </>
  )
}

function Atalho({ atalho, aoMudar }: { atalho: string; aoMudar: (atalho: string) => void }) {
  const [ouvindo, setOuvindo] = useState(false)
  const aoTeclar = (e: KeyboardEvent) => {
    if (!ouvindo || e.key === 'Tab') return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') return setOuvindo(false)
    const novo = lerTeclas(e)
    if (!novo) return
    aoMudar(novo)
    setOuvindo(false)
  }
  return (
    <div className="linha">
      <span>Atalho do overlay</span>
      <button
        type="button"
        className="atalho"
        aria-label={`Atalho do overlay: ${teclasDoAtalho(atalho).join(' + ')}. Clique para trocar.`}
        title="Clique para trocar"
        onClick={() => setOuvindo(true)}
        onKeyDown={aoTeclar}
        onBlur={() => setOuvindo(false)}
      >
        {ouvindo ? 'Aperte o novo atalho, com Ctrl ou Alt…' : teclasDoAtalho(atalho).map((t) => <kbd key={t}>{t}</kbd>)}
      </button>
    </div>
  )
}

interface PropsPrevia {
  ajustes: Ajustes
  arte: string | null
  aoMover: (peca: Peca, lugar: Lugar) => void
}

/** A tela do jogo em miniatura. Cada peça mostra só o nome dela. */
function Previa({ ajustes, arte, aoMover }: PropsPrevia) {
  const area = useRef<HTMLDivElement>(null)
  /** A distância entre o ponteiro e o canto da peça. */
  const pega = useRef({ x: 0, y: 0 })
  const pegar = (e: PointerEvent<HTMLButtonElement>) => {
    const peca = e.currentTarget.getBoundingClientRect()
    pega.current = { x: e.clientX - peca.left, y: e.clientY - peca.top }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const arrastar = (e: PointerEvent<HTMLButtonElement>, peca: Peca) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const tela = area.current!.getBoundingClientRect()
    const { width, height } = e.currentTarget.getBoundingClientRect()
    aoMover(peca, {
      x: limitar((e.clientX - pega.current.x - tela.left) / (tela.width - width)),
      y: limitar((e.clientY - pega.current.y - tela.top) / (tela.height - height))
    })
  }
  const teclar = (e: KeyboardEvent, peca: Peca) => {
    const [dx, dy] = { ArrowLeft: [-PASSO, 0], ArrowRight: [PASSO, 0], ArrowUp: [0, -PASSO], ArrowDown: [0, PASSO] }[e.key] ?? [0, 0]
    if (!dx && !dy) return
    e.preventDefault()
    const { x, y } = ajustes.lugares[peca]
    aoMover(peca, { x: limitar(x + dx!), y: limitar(y + dy!) })
  }
  return (
    <div className="previa">
      {arte && <img key={arte} src={arte} alt="" onError={(e) => (e.currentTarget.hidden = true)} />}
      <div ref={area}>
        {PECAS.filter((p) => ajustes.fixadas[p]).map((peca) => {
          const { nome, icone: Icone } = NOMES[peca]
          return (
            <button
              key={peca}
              type="button"
              className={peca}
              aria-label={`Mover ${nome}`}
              style={{ ...posicao(ajustes.lugares[peca]), opacity: ajustes.opacidade }}
              onPointerDown={pegar}
              onPointerMove={(e) => arrastar(e, peca)}
              onKeyDown={(e) => teclar(e, peca)}
            >
              <Icone aria-hidden size={16} />
              {nome}
            </button>
          )
        })}
      </div>
    </div>
  )
}
