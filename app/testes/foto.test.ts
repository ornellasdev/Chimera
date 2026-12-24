import { expect, it } from 'vitest'
import { centralizar, ladoDoRecorte, limitar, ZOOM_MAXIMO } from '../src/renderer/src/foto'

const DEITADA = { width: 800, height: 400 }

it('começa no meio, com o maior quadrado que cabe', () => {
  const recorte = centralizar(DEITADA)
  expect(recorte).toEqual({ x: 400, y: 200, zoom: 1 })
  expect(ladoDoRecorte(DEITADA, recorte.zoom)).toBe(400)
})

it('não deixa o recorte sair da imagem, nem quando o zoom diminui', () => {
  expect(limitar(DEITADA, { x: -50, y: 999, zoom: 1 })).toEqual({ x: 200, y: 200, zoom: 1 })
  expect(limitar(DEITADA, { x: 790, y: 10, zoom: 2 })).toEqual({ x: 700, y: 100, zoom: 2 })
  expect(limitar(DEITADA, { x: 700, y: 100, zoom: 0.5 })).toEqual({ x: 600, y: 200, zoom: 1 })
  expect(limitar(DEITADA, { x: 400, y: 200, zoom: 99 }).zoom).toBe(ZOOM_MAXIMO)
})
