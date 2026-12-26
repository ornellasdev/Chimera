import { Activity, Check, Gauge, MessageSquareText, MonitorPlay, Move, ShieldCheck, Trophy, Users, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { JogoNaTela } from '../../../compartilhado/api'
import {
  ajustesDoJogo,
  lerTeclas,
  OPACIDADE_MINIMA,
  PECAS,
  SISTEMAS_LINUX,
  teclasDoAtalho,
  type AjustesDoOverlay as Ajustes,
  type ConfigDoOverlay,
  type Lugar,
  type OverlayNaTela,
  type Peca,
  type SistemaLinux
} from '../../../compartilhado/overlay'
import { posicao } from '../overlay/partes'
import { t } from '../../../compartilhado/idioma'

const NOMES: Record<Peca, { nome: string; icone: LucideIcon }> = {
  desempenho: { nome: t('Desempenho'), icone: Activity },
  voz: { nome: t('Quem está falando'), icone: Users },
  transmissao: { nome: t('Transmissão flutuante'), icone: MonitorPlay },
  chat: { nome: 'Chat', icone: MessageSquareText },
  conquistas: { nome: t('Conquistas'), icone: Trophy }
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
    const ver = () => void window.kymera.overlay.ver().then(setOverlay)
    ver()
    // A pessoa pode voltar do terminal, onde instalou o MangoHud.
    window.addEventListener('focus', ver)
    return () => {
      window.removeEventListener('focus', ver)
      cancelar()
    }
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
    if (!resultado.ok) return aoFalhar(resultado.erro)
    setRascunho(null)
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
          {t('Perfil do jogo')}
          <select value={jogo} onChange={(e) => setJogo(e.target.value)}>
            <option value={TODOS}>{t('Todos os jogos')}</option>
            {jogos
              .filter((j) => j.instalado)
              .map((j) => (
                <option key={j.id} value={j.id}>
                  {j.nome}
                  {config.jogos[j.id] ? t(' (próprio)') : ''}
                </option>
              ))}
          </select>
        </label>
      </header>
      {overlay.indisponivel && <p className="erro">{t('Este sistema não deixa o Kymera ficar por cima dos jogos, porque falta o XWayland.')}</p>}
      <div className="lados">
        <section aria-labelledby="previa-do-overlay">
          <h2 id="previa-do-overlay">{t('Prévia no jogo')}</h2>
          <Previa ajustes={ajustes} arte={arte} aoMover={(peca, lugar) => ajustar({ lugares: { ...ajustes.lugares, [peca]: lugar } })} />
          <p className="nota">
            <Move aria-hidden size={18} />
            {t('Arraste os elementos para reposicionar, ou use as setas do teclado.')}
          </p>
          <Atalho atalho={config.atalho} aoMudar={(atalho) => mudar({ atalho })} />
          {overlay.atalhoOcupado && !rascunho && (
            <p className="erro" role="alert">
              {t('Outro programa já usa esse atalho. Escolha outro.')}
            </p>
          )}
          <label className="linha">
            {t('Opacidade')}
            <input type="range" min={OPACIDADE_MINIMA} max={1} step={0.05} value={ajustes.opacidade} onChange={(e) => ajustar({ opacidade: Number(e.target.value) })} />
            <output>{Math.round(ajustes.opacidade * 100)}%</output>
          </label>
          {overlay.fps && <Fps fps={overlay.fps} ligado={ajustes.fps} steam={!doJogo || doJogo.startsWith('steam:')} aoMudar={(fps) => ajustar({ fps })} />}
        </section>
        <section aria-labelledby="fixados-no-jogo">
          <h2 id="fixados-no-jogo">{t('Fixados no jogo')}</h2>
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
          <h2>{t('Privacidade')}</h2>
          <div className="linha">
            <ShieldCheck aria-hidden size={22} />
            <span>{t('Ocultar prévias de mensagens')}</span>
            <Chave nome={t('Ocultar prévias de mensagens')} ligada={ajustes.ocultarMensagens} aoMudar={(ocultarMensagens) => ajustar({ ocultarMensagens })} />
          </div>
          {doJogo && config.jogos[doJogo] && (
            <button type="button" className="secundario" onClick={usarOGeral}>
              {t('Usar os ajustes de todos os jogos')}
            </button>
          )}
        </section>
      </div>
      <p className="nota">
        {t('O overlay é uma janela por cima do jogo e não mexe nele')}{overlay.fps && t(', a não ser com os FPS ligados')}.
        {navigator.userAgent.includes('Windows') &&
          t(' Ele não aparece sobre jogos em tela cheia exclusiva: escolha “janela sem bordas” nas opções do jogo.')}
        {overlay.wayland &&
          t(' No Wayland, o atalho chega ao Kymera nos jogos que usam o X11, como quase todos os do Proton. Para os outros, crie nas configurações do sistema um atalho para o comando “kymera --overlay”.')}
      </p>
      <footer>
        <button type="button" className="secundario" disabled={rascunho !== null || !overlay.config.ligado || overlay.indisponivel} onClick={() => void experimentar()}>
          {t('Experimentar agora')}
        </button>
        <button type="button" className="secundario" disabled={!rascunho} onClick={() => setRascunho(null)}>
          {t('Cancelar')}
        </button>
        <button type="button" className="principal" disabled={!rascunho} onClick={() => void salvar()}>
          <Check aria-hidden size={18} />
          {t('Salvar alterações')}
        </button>
      </footer>
    </div>
  )
}

function Chave({ nome, ligada, aoMudar }: { nome: string; ligada: boolean; aoMudar: (ligada: boolean) => void }) {
  return <input type="checkbox" role="switch" aria-label={nome} checked={ligada} onChange={(e) => aoMudar(e.target.checked)} />
}

interface PropsDosFps {
  fps: NonNullable<OverlayNaTela['fps']>
  ligado: boolean
  steam: boolean
  aoMudar: (ligado: boolean) => void
}

function Fps({ fps, ligado, steam, aoMudar }: PropsDosFps) {
  /** Os passos não se fecham sozinhos quando a instalação termina no meio deles. */
  const [faltava] = useState(!fps.instalado)
  const [sistema, setSistema] = useState<SistemaLinux>(fps.sistema ?? 'arch')
  return (
    <>
      <h2>FPS</h2>
      <div className="linha">
        <Gauge aria-hidden size={22} />
        <span>{t('Contar os FPS com o MangoHud')}</span>
        <Chave nome={t('Contar os FPS com o MangoHud')} ligada={ligado} aoMudar={aoMudar} />
      </div>
      <p className="nota">
        {t('O MangoHud entra no jogo para contar os quadros. Em jogos online com anti-trapaça, isso pode bloquear a sua conta. Para ligar em um jogo só, escolha-o em “Perfil do jogo”.')}
      </p>
      <details className="passos-do-mangohud" open={faltava}>
        <summary>{t('Como instalar e usar o MangoHud')}</summary>
        <p role="status" className={fps.instalado ? 'instalado' : undefined}>
          {fps.instalado ? t('O MangoHud já está instalado. Siga do passo 3.') : t('O MangoHud ainda não está neste computador.')}
        </p>
        <ol>
          <li>
            <label>
              {t('Escolha o seu sistema:')}
              <select value={sistema} onChange={(e) => setSistema(e.target.value as SistemaLinux)}>
                {Object.entries(SISTEMAS_LINUX).map(([id, { nome }]) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
              </select>
            </label>
          </li>
          <li>
            {t('Abra o terminal, cole este comando e aperte Enter. Ele pede a sua senha.')}
            <ParaCopiar nome={t('Copiar o comando')} texto={SISTEMAS_LINUX[sistema].comando} />
          </li>
          <li>{t('Volte para esta tela, ligue “Contar os FPS com o MangoHud” e clique em “Salvar alterações”.')}</li>
          {steam && (
            <li>
              {t('Só para jogos da Steam: na Steam, clique com o botão direito no jogo, abra Propriedades e cole este texto em Opções de inicialização, na parte Geral.')}
              <ParaCopiar nome={t('Copiar o texto da Steam')} texto={fps.opcoesDaSteam} />
            </li>
          )}
          <li>{t('Abra o jogo. Se ele já estava aberto, feche e abra de novo. Os FPS aparecem em Desempenho, no overlay.')}</li>
        </ol>
      </details>
    </>
  )
}

function ParaCopiar({ nome, texto }: { nome: string; texto: string }) {
  const [copiado, setCopiado] = useState<string | null>(null)
  const copiar = async () => {
    await window.kymera.copiarTexto(texto)
    setCopiado(texto)
  }
  return (
    <div className="para-copiar">
      <code>{texto}</code>
      <button type="button" className="secundario" aria-label={nome} onClick={() => void copiar()}>
        {copiado === texto ? t('Copiado') : t('Copiar')}
      </button>
    </div>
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
      <span>{t('Atalho do overlay')}</span>
      <button
        type="button"
        className="atalho"
        aria-label={t('Atalho do overlay: {atalho}. Clique para trocar.', { atalho: teclasDoAtalho(atalho).join(' + ') })}
        title={t('Clique para trocar')}
        onClick={() => setOuvindo(true)}
        onKeyDown={aoTeclar}
        onBlur={() => setOuvindo(false)}
      >
        {ouvindo ? t('Aperte o novo atalho, com Ctrl ou Alt…') : teclasDoAtalho(atalho).map((t) => <kbd key={t}>{t}</kbd>)}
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
    const largura = tela.width - width
    const altura = tela.height - height
    aoMover(peca, {
      x: largura > 0 ? limitar((e.clientX - pega.current.x - tela.left) / largura) : 0,
      y: altura > 0 ? limitar((e.clientY - pega.current.y - tela.top) / altura) : 0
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
              aria-label={t('Mover {nome}', { nome })}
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
