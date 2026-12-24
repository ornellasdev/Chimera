import type { CopiaNaTela, SituacaoDoSave } from '../../compartilhado/api'

/** Um backup na nuvem, com o que é preciso saber sem baixá-lo. */
export interface Copia {
  id: string
  /** Identifica o jogo em todos os computadores. */
  jogo: string
  nome: string
  /** Hora do Google, então os relógios dos computadores não importam. */
  quando: string
  computador: string
  nomeDoComputador: string
  /** Resumo do conteúdo: duas cópias com o mesmo save têm o mesmo. */
  resumo: string
  /** Tudo o que havia na nuvem até esta hora já foi levado em conta nesta cópia. */
  ate: string
  tamanho: number
  arquivos: number
  tipo: 'automatica' | 'manual' | 'antes'
  /** Lugares do computador que a cópia usa, como `winAppData`. */
  raizes: string[]
}

/** Automáticas guardadas por jogo. As mais velhas vão para a lixeira do Drive. */
export const AUTOMATICAS_POR_JOGO = 20

const daMaisNova = (a: Copia, b: Copia) => b.quando.localeCompare(a.quando)

/** `nova` já leva em conta o que havia em `velha`. */
export const substitui = (nova: Copia, velha: Copia): boolean =>
  nova.id !== velha.id &&
  (velha.quando <= nova.ate || (nova.computador === velha.computador && velha.quando < nova.quando))

/** Cópias que nenhuma outra substituiu. Mais de uma quer dizer que o jogo andou em dois lugares. */
export const atuais = (copias: Copia[]): Copia[] =>
  copias.filter((c) => !copias.some((outra) => substitui(outra, c))).sort(daMaisNova)

export const maisNova = (copias: Copia[]): string => copias.reduce((q, c) => (c.quando > q ? c.quando : q), '')

interface Entrada {
  /** Resumo do save deste computador, ou `null` se não houver nenhum. */
  local: string | null
  copias: Copia[]
  computador: string
  /** Hora da cópia mais nova que este computador já levou em conta. */
  ate: string
}

/** Compara o save daqui com os da nuvem. Na dúvida, responde `escolher`, que não troca nada sozinho. */
export function comparar({ local, copias, computador, ate }: Entrada): SituacaoDoSave {
  if (local === null) return copias.length > 0 ? 'na-nuvem' : 'sem-save'
  if (copias.length === 0) return 'sem-copia'
  const pontas = atuais(copias)
  const deFora = pontas.filter((c) => c.computador !== computador && c.quando > ate && c.resumo !== local)
  if (deFora.length === 0) return pontas.some((c) => c.resumo === local) ? 'em-dia' : 'mudou'
  const daqui = copias.filter((c) => c.resumo === local)
  const [unica] = deFora
  return deFora.length === 1 && daqui.some((c) => substitui(unica!, c)) && pontas.length === 1 ? 'nova' : 'escolher'
}

/** Automáticas que passaram do limite. As atuais nunca entram, mesmo que sejam velhas. */
export function sobrando(copias: Copia[]): Copia[] {
  const pontas = new Set(atuais(copias).map((c) => c.id))
  return copias
    .filter((c) => c.tipo !== 'manual')
    .sort(daMaisNova)
    .slice(AUTOMATICAS_POR_JOGO)
    .filter((c) => !pontas.has(c.id))
}

/** Cópias de um jogo como a interface mostra. */
export function mostrarCopias(copias: Copia[], computador: string, serve: (copia: Copia) => boolean): CopiaNaTela[] {
  const pontas = new Set(atuais(copias).map((c) => c.id))
  return [...copias].sort(daMaisNova).map((c) => ({
    id: c.id,
    quando: c.quando,
    computador: c.nomeDoComputador,
    esteComputador: c.computador === computador,
    tamanho: c.tamanho,
    arquivos: c.arquivos,
    tipo: c.tipo,
    atual: pontas.has(c.id),
    serve: serve(c)
  }))
}

export function porJogo(copias: Copia[]): Map<string, Copia[]> {
  const jogos = new Map<string, Copia[]>()
  for (const copia of copias) jogos.set(copia.jogo, [...(jogos.get(copia.jogo) ?? []), copia])
  return jogos
}
