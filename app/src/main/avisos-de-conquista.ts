import { Notification } from 'electron'
import { t } from '../compartilhado/idioma'
import type { Overlay } from './overlay/overlay'

/** Sem guardar os avisos, o Electron pode descartá-los antes da hora. */
const abertos = new Set<Notification>()

/** Mostra a conquista por cima do jogo ou, sem o overlay, pelo sistema. */
export function avisarConquista(conquista: string, jogo: string, overlay: Pick<Overlay, 'avisar'>): void {
  const titulo = t('Conquista do Kymera')
  const texto = `${conquista} · ${jogo}`
  if (overlay.avisar({ id: `conquista ${texto}`, titulo, texto }) || !Notification.isSupported()) return
  const aviso = new Notification({ title: titulo, body: texto })
  abertos.add(aviso)
  aviso.on('close', () => abertos.delete(aviso))
  aviso.show()
}

/** Ao sair da conta, os avisos dela somem. */
export function fecharAvisosDeConquista(): void {
  for (const aviso of abertos) aviso.close()
  abertos.clear()
}
