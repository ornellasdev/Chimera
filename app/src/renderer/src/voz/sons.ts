import { useSyncExternalStore } from 'react'
import daLigacao from '../../../../../Sons/OGG/toque.ogg'
import doPedido from '../../../../../Sons/OGG/chat.ogg'
import { usarSaida } from './aparelhos'

export type Aviso = 'entrou' | 'saiu' | 'caiu' | 'voltou'

/** De 0 a 1: o toque de quem recebe uma ligação, os avisos da chamada, os efeitos que as pessoas tocam e os pedidos de amizade. Vale só neste aparelho. */
export interface VolumesDosSons {
  toque: number
  avisos: number
  efeitos: number
  pedidos: number
}

const CHAVE = 'sons-da-chamada'
const PADRAO: VolumesDosSons = { toque: 1, avisos: 1, efeitos: 0.7, pedidos: 1 }
const AVISOS = import.meta.glob<string>('../../../../../Sons/OGG/chamada/*.ogg', { eager: true, query: '?url&no-inline', import: 'default' })

/** O endereço de cada som, pelo nome do arquivo. */
export const porNome = (arquivos: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(arquivos).map(([caminho, url]) => [caminho.replace(/^.*\/|\.ogg$/g, ''), url]))

const DOS_AVISOS = porNome(AVISOS)
const ouvintes = new Set<() => void>()
let guardados = ler()

function ler(): VolumesDosSons {
  try {
    const salvos = JSON.parse(localStorage.getItem(CHAVE) ?? '{}') as Partial<VolumesDosSons>
    const entre = (qual: keyof VolumesDosSons) => {
      const valor = salvos[qual]
      return typeof valor === 'number' && valor >= 0 && valor <= 1 ? valor : PADRAO[qual]
    }
    return { toque: entre('toque'), avisos: entre('avisos'), efeitos: entre('efeitos'), pedidos: entre('pedidos') }
  } catch {
    return PADRAO
  }
}

export const volumesDosSons = () => guardados

export function mudarSons(mudanca: Partial<VolumesDosSons>): void {
  guardados = { ...guardados, ...mudanca }
  localStorage.setItem(CHAVE, JSON.stringify(guardados))
  for (const avisar of ouvintes) avisar()
}

export function useSons(): VolumesDosSons {
  return useSyncExternalStore((avisar) => {
    ouvintes.add(avisar)
    return () => void ouvintes.delete(avisar)
  }, volumesDosSons)
}

/** Toca pelo aparelho que a pessoa escolheu para a chamada. */
export async function tocar(url: string, volume: number): Promise<void> {
  if (volume === 0) return
  const som = new Audio(url)
  som.volume = volume
  try {
    await usarSaida(som).catch((erro) => console.error('Saída de som:', erro))
    await som.play()
  } catch (erro) {
    console.error('Tocar um som:', erro)
  }
}

export const tocarAviso = (aviso: Aviso) => void tocar(DOS_AVISOS[aviso]!, guardados.avisos)
/** Uma vez só, para ouvir nas Configurações. */
export const ouvirToque = () => void tocar(daLigacao, guardados.toque)

/** Toca sem parar até a pessoa responder. Devolve como parar. */
export function tocarLigacao(): () => void {
  if (guardados.toque === 0) return () => {}
  const som = new Audio(daLigacao)
  som.volume = guardados.toque
  // O arquivo já termina em silêncio. Um relógio atrasaria com a janela escondida atrás do jogo.
  som.loop = true
  let parou = false
  void usarSaida(som)
    .catch((erro) => console.error('Saída de som:', erro))
    .then(() => (parou ? undefined : som.play()))
    .catch((erro) => !parou && console.error('Tocar a ligação:', erro))
  return () => {
    parou = true
    som.pause()
  }
}
export const tocarPedido = () => void tocar(doPedido, guardados.pedidos)
