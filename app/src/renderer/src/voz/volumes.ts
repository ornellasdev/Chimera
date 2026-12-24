/** De 0 a 1, para cada pessoa: a voz dela e o som do que ela transmite. */
export interface Volumes {
  voz: number
  tela: number
}

const CHAVE = 'volumes-da-chamada'
export const VOLUME_CHEIO: Volumes = { voz: 1, tela: 1 }

const entre = (valor: unknown) => (typeof valor === 'number' && valor >= 0 && valor <= 1 ? valor : 1)

/** Os volumes que a pessoa ajustou neste aparelho. */
export function lerVolumes(): Map<string, Volumes> {
  try {
    const salvos = JSON.parse(localStorage.getItem(CHAVE) ?? '{}') as Record<string, Partial<Volumes>>
    return new Map(Object.entries(salvos).map(([id, v]) => [id, { voz: entre(v.voz), tela: entre(v.tela) }]))
  } catch {
    return new Map()
  }
}

export function guardarVolumes(volumes: ReadonlyMap<string, Volumes>): void {
  const mudados = [...volumes].filter(([, v]) => v.voz !== 1 || v.tela !== 1)
  localStorage.setItem(CHAVE, JSON.stringify(Object.fromEntries(mudados)))
}
