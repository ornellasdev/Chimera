import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export interface Retangulo {
  x: number
  y: number
  width: number
  height: number
}

export interface JanelaSalva extends Partial<Pick<Retangulo, 'x' | 'y'>> {
  width: number
  height: number
  maximizada: boolean
}

export const TAMANHO_MINIMO = { width: 960, height: 600 }
export const JANELA_PADRAO: JanelaSalva = { width: 1280, height: 760, maximizada: false }

const numero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Valida o que foi lido do disco e descarta posições fora das telas atuais. */
export function restaurarJanela(dados: unknown, telas: Retangulo[]): JanelaSalva {
  if (typeof dados !== 'object' || dados === null) return JANELA_PADRAO
  const d = dados as Record<string, unknown>
  if (!numero(d.width) || !numero(d.height)) return JANELA_PADRAO

  const janela: JanelaSalva = {
    width: Math.max(d.width, TAMANHO_MINIMO.width),
    height: Math.max(d.height, TAMANHO_MINIMO.height),
    maximizada: d.maximizada === true
  }
  const { x, y } = d
  if (numero(x) && numero(y)) {
    const visivel = telas.some(
      (t) =>
        x + janela.width > t.x + 100 &&
        x < t.x + t.width - 100 &&
        y >= t.y &&
        y < t.y + t.height - 50
    )
    if (visivel) return { ...janela, x, y }
  }
  return janela
}

export function lerJanela(arquivo: string, telas: Retangulo[]): JanelaSalva {
  try {
    return restaurarJanela(JSON.parse(readFileSync(arquivo, 'utf8')), telas)
  } catch {
    return JANELA_PADRAO
  }
}

export function gravarJanela(arquivo: string, janela: JanelaSalva): void {
  try {
    mkdirSync(dirname(arquivo), { recursive: true })
    writeFileSync(arquivo, JSON.stringify(janela))
  } catch (erro) {
    console.error('Não foi possível salvar o tamanho da janela:', erro)
  }
}
