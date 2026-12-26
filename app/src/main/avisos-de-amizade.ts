import { Notification } from 'electron'
import { t } from '../compartilhado/idioma'
import { mostrarKymera } from './janela-principal'
import type { Overlay } from './overlay/overlay'

/** Sem guardar os avisos, o Electron pode descartá-los antes do clique. */
const abertos = new Map<string, Notification>()

/** Mostra o pedido por cima do jogo ou, sem o overlay, pelo sistema. O som é do Kymera, então o do sistema não toca. */
export function avisarPedido(
  { id, nome }: { id: string; nome: string },
  overlay: Pick<Overlay, 'avisar'>,
  aoAbrir: () => void
): void {
  const titulo = t('Pedido de amizade')
  const texto = t('{nome} quer ser seu amigo', { nome })
  const abrir = () => {
    mostrarKymera()
    aoAbrir()
  }
  if (overlay.avisar({ id: `amizade ${id}`, titulo, texto, acao: { nome: t('Ver pedido'), fazer: abrir } })) return
  if (!Notification.isSupported()) return
  abertos.get(id)?.close()
  const aviso = new Notification({ title: titulo, body: texto, silent: true })
  abertos.set(id, aviso)
  aviso.on('close', () => abertos.get(id) === aviso && abertos.delete(id))
  aviso.on('click', abrir)
  aviso.show()
}

/** Ao sair da conta, os avisos dela somem. */
export function fecharAvisosDeAmizade(): void {
  for (const aviso of abertos.values()) aviso.close()
  abertos.clear()
}
