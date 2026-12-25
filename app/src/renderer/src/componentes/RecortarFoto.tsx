import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { desenhar, LADO_DA_FOTO, ladoDoRecorte, limitar, ZOOM_MAXIMO, type Recorte } from '../foto'
import { t } from '../../../compartilhado/idioma'

/** Quanto cada seta do teclado move, em partes do recorte. */
const PASSO = 0.05
const SETAS: Record<string, [number, number]> = {
  ArrowLeft: [-PASSO, 0],
  ArrowRight: [PASSO, 0],
  ArrowUp: [0, -PASSO],
  ArrowDown: [0, PASSO]
}

interface Props {
  imagem: HTMLCanvasElement
  recorte: Recorte
  aoMudar: (recorte: Recorte) => void
}

/** Prévia redonda da foto nova. Arrastar escolhe a parte que aparece. */
export function RecortarFoto({ imagem, recorte, aoMudar }: Props) {
  const tela = useRef<HTMLCanvasElement>(null)
  /** Onde o dedo ou o mouse estava. */
  const ponto = useRef({ x: 0, y: 0 })
  useEffect(() => desenhar(tela.current!, imagem, recorte), [imagem, recorte])

  /** `dx` e `dy` são partes do lado do recorte. */
  const mover = (dx: number, dy: number) => {
    const lado = ladoDoRecorte(imagem, recorte.zoom)
    aoMudar(limitar(imagem, { ...recorte, x: recorte.x + dx * lado, y: recorte.y + dy * lado }))
  }
  const arrastar = (evento: PointerEvent<HTMLCanvasElement>) => {
    if (!evento.currentTarget.hasPointerCapture(evento.pointerId)) return
    const { clientWidth } = evento.currentTarget
    const { x, y } = ponto.current
    ponto.current = { x: evento.clientX, y: evento.clientY }
    mover((x - evento.clientX) / clientWidth, (y - evento.clientY) / clientWidth)
  }
  const teclar = (evento: KeyboardEvent) => {
    const seta = SETAS[evento.key]
    if (!seta) return
    evento.preventDefault()
    mover(...seta)
  }

  return (
    <canvas
      ref={tela}
      width={LADO_DA_FOTO}
      height={LADO_DA_FOTO}
      tabIndex={0}
      role="img"
      aria-label={t('Foto nova. Use as setas para mover.')}
      onPointerDown={(e) => {
        ponto.current = { x: e.clientX, y: e.clientY }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={arrastar}
      onKeyDown={teclar}
    />
  )
}

export function Zoom({ imagem, recorte, aoMudar }: Props) {
  return (
    <label className="campo">
      Zoom
      <input
        type="range"
        min={1}
        max={ZOOM_MAXIMO}
        step={0.05}
        value={recorte.zoom}
        onChange={(e) => aoMudar(limitar(imagem, { ...recorte, zoom: Number(e.target.value) }))}
      />
    </label>
  )
}
