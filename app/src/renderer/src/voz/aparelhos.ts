import { useSyncExternalStore } from 'react'
import { t } from '../../../compartilhado/idioma'

export type TipoDeAparelho = 'audioinput' | 'audiooutput' | 'videoinput'

export interface Aparelho {
  id: string
  nome: string
}

/** Só o computador deixa escolher por onde sai o som. No Android, ele sai pelo aparelho do microfone. */
export const escolheSaida = 'setSinkId' in HTMLMediaElement.prototype

const CHAVES: Record<TipoDeAparelho, string> = {
  audioinput: 'microfone',
  audiooutput: 'saida-de-som',
  videoinput: 'camera'
}
/** Apelidos que o navegador dá ao padrão do sistema, que já é a primeira opção. */
const APELIDOS = ['', 'default', 'communications']
/** Fonte que o próprio Kymera cria no Linux para transmitir o som do computador. */
const DO_KYMERA = 'Kymera-'

/** Os nomes que o navegador do Android dá aos aparelhos. */
const NOMES_DO_ANDROID: Record<string, string> = {
  Speakerphone: t('Alto-falante'),
  'Headset earpiece': t('Fone de ouvido do celular'),
  'Wired headset': t('Fone com fio'),
  'Bluetooth headset': t('Fone Bluetooth'),
  'USB audio': t('Áudio USB')
}

export function traduzirNome(nome: string): string {
  const camera = /^camera2? (\d+), facing (front|back)$/.exec(nome)
  if (camera) return camera[2] === 'front' ? t('Câmera frontal ({numero})', { numero: camera[1] }) : t('Câmera traseira ({numero})', { numero: camera[1] })
  return NOMES_DO_ANDROID[nome] ?? nome
}

const ouvintes = new Set<() => void>()

/** O aparelho que a pessoa escolheu, ou nulo para o padrão do sistema. */
export function aparelhoEscolhido(tipo: TipoDeAparelho): Aparelho | null {
  try {
    const { id, nome } = JSON.parse(localStorage.getItem(CHAVES[tipo]) ?? '{}') as Partial<Aparelho>
    return typeof id === 'string' && typeof nome === 'string' ? { id, nome } : null
  } catch {
    return null
  }
}

export function escolherAparelho(tipo: TipoDeAparelho, aparelho: Aparelho | null): void {
  if (aparelho) localStorage.setItem(CHAVES[tipo], JSON.stringify({ id: aparelho.id, nome: aparelho.nome }))
  else localStorage.removeItem(CHAVES[tipo])
  for (const avisar of ouvintes) avisar()
}

/** O id do aparelho escolhido, ou vazio para o padrão. */
export function useEscolhido(tipo: TipoDeAparelho): string {
  return useSyncExternalStore(
    (avisar) => {
      ouvintes.add(avisar)
      return () => void ouvintes.delete(avisar)
    },
    () => aparelhoEscolhido(tipo)?.id ?? ''
  )
}

/** Os aparelhos ligados agora. Antes da permissão, o navegador não diz os nomes, e a lista fica vazia. */
export async function listarAparelhos(tipo: TipoDeAparelho): Promise<Aparelho[]> {
  const todos = (await navigator.mediaDevices?.enumerateDevices()) ?? []
  return todos
    .filter((a) => a.kind === tipo && a.label && !APELIDOS.includes(a.deviceId) && !a.label.includes(DO_KYMERA))
    .map((a) => ({ id: a.deviceId, nome: a.label }))
}

/** O escolhido, se estiver ligado. O id pode mudar entre uma vez e outra, e aí vale o nome. */
export async function acharEscolhido(tipo: TipoDeAparelho): Promise<string | undefined> {
  const escolhido = aparelhoEscolhido(tipo)
  if (!escolhido) return undefined
  const ligados = await listarAparelhos(tipo)
  return (ligados.find((a) => a.id === escolhido.id) ?? ligados.find((a) => a.nome === escolhido.nome))?.id
}

/** Sem o aparelho escolhido, vale o padrão, para a chamada nunca ficar sem som por isso. */
export async function abrirMicrofone(): Promise<MediaStream> {
  const id = await acharEscolhido('audioinput')
  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      ...(id && { deviceId: { exact: id } })
    }
  })
}

export async function abrirCamera(): Promise<MediaStream> {
  const id = await acharEscolhido('videoinput')
  return navigator.mediaDevices.getUserMedia({
    video: {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30, max: 30 },
      // No celular, a câmera da frente é a que se espera em uma chamada.
      ...(id ? { deviceId: { exact: id } } : { facingMode: 'user' })
    }
  })
}

/** Faz o som sair pelo aparelho escolhido. */
export async function usarSaida(som: HTMLAudioElement): Promise<void> {
  if (!escolheSaida) return
  const id = (await acharEscolhido('audiooutput')) ?? ''
  if (som.sinkId !== id) await som.setSinkId(id)
}

/** Diz o que impediu de abrir o microfone ou a câmera. */
export function explicarFalha(erro: unknown, aparelho: 'o microfone' | 'a câmera'): string {
  const motivo = erro instanceof DOMException ? erro.name : ''
  if (motivo === 'NotAllowedError') return t('O Kymera não tem permissão para usar {aparelho}.', { aparelho: t(aparelho) })
  if (motivo === 'NotReadableError') return t('Outro programa está usando {aparelho}. Feche-o e tente de novo.', { aparelho: t(aparelho) })
  return aparelho === 'a câmera' ? t('O Kymera não achou uma câmera.') : t('O Kymera não achou um microfone.')
}

/** Mede o volume do microfone, de 0 a 1. */
export function criarMedidor(microfone: MediaStream): { medir: () => number; fechar: () => void } {
  const contexto = new AudioContext()
  const analisador = contexto.createAnalyser()
  analisador.fftSize = 1024
  contexto.createMediaStreamSource(microfone).connect(analisador)
  const ondas = new Float32Array(analisador.fftSize)
  return {
    medir: () => {
      analisador.getFloatTimeDomainData(ondas)
      return ondas.reduce((maior, onda) => Math.max(maior, Math.abs(onda)), 0)
    },
    fechar: () => void contexto.close()
  }
}
