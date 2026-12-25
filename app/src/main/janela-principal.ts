import type { BrowserWindow } from 'electron'
import { traduzirErros } from '../compartilhado/mensagens'

let principal: BrowserWindow | null = null

/** A janela do Kymera. As do overlay não contam. */
export const janelaPrincipal = () => (principal?.isDestroyed() ? null : principal)

export function guardarPrincipal(janela: BrowserWindow | null): void {
  principal = janela
}

export function enviarAPrincipal(canal: string, ...dados: unknown[]): void {
  janelaPrincipal()?.webContents.send(canal, ...dados.map(traduzirErros))
}

export function mostrarKymera(): void {
  const janela = janelaPrincipal()
  if (janela?.isMinimized()) janela.restore()
  janela?.show()
  janela?.focus()
}
