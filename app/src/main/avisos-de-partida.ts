import { Notification } from 'electron'
import type { PartidaNaTela } from '../compartilhado/api'
import { t } from '../compartilhado/idioma'
import { formatarQuando } from '../compartilhado/partida'
import { mostrarKymera } from './janela-principal'
import type { Overlay } from './overlay/overlay'

interface AvisoDePartida {
  /** Um aviso novo com o mesmo id toma o lugar do antigo. */
  id: string
  titulo: string
  texto: string
  /** O botão do cartão no overlay. Sem ele, o botão abre a partida. */
  acao?: { nome: string; fazer(): void }
  /** A pessoa quer ver a partida. */
  aoAbrir(): void
}

const descrever = ({ nome, jogo, quando }: PartidaNaTela) => `${nome} · ${jogo.nome} · ${formatarQuando(quando)}`

export const avisoDoConvite = (de: string, partida: PartidaNaTela): Pick<AvisoDePartida, 'id' | 'titulo' | 'texto'> => ({
  id: `convite ${partida.codigo}`,
  titulo: t('{de} chamou você para jogar', { de }),
  texto: descrever(partida)
})

export const avisoDoLembrete = (partida: PartidaNaTela): Pick<AvisoDePartida, 'id' | 'titulo' | 'texto'> => ({
  id: `lembrete ${partida.codigo}`,
  titulo: t('Sua partida já vai começar'),
  texto: descrever(partida)
})

/** Sem guardar os avisos, o Electron pode descartá-los antes do clique. */
const abertos = new Map<string, Notification>()

/** Único ponto por onde saem os convites e os lembretes de partida: por cima do jogo ou, sem o overlay, pelo sistema. */
export function avisarPartida(
  { id, titulo, texto, acao, aoAbrir }: AvisoDePartida,
  overlay: Pick<Overlay, 'avisar'>
): void {
  const abrir = () => {
    mostrarKymera()
    aoAbrir()
  }
  if (overlay.avisar({ id, titulo, texto, acao: acao ?? { nome: t('Ver partida'), fazer: abrir } })) return
  if (!Notification.isSupported()) return
  abertos.get(id)?.close()
  // No Linux, só um aviso urgente aparece por cima de um jogo em tela cheia.
  const aviso = new Notification({ title: titulo, body: texto, urgency: 'critical' })
  abertos.set(id, aviso)
  aviso.on('close', () => abertos.get(id) === aviso && abertos.delete(id))
  aviso.on('click', abrir)
  aviso.show()
}

/** Ao sair da conta, os avisos dela somem. */
export function fecharAvisosDePartida(): void {
  for (const aviso of abertos.values()) aviso.close()
  abertos.clear()
}
