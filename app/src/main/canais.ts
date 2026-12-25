import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { traduzirErros } from '../compartilhado/mensagens'

/** Responde a interface. Os erros são escritos em português, e saem daqui no idioma da pessoa. */
export function atender(canal: string, responder: (evento: IpcMainInvokeEvent, ...dados: any[]) => unknown): void {
  ipcMain.handle(canal, async (evento, ...dados) => traduzirErros(await responder(evento, ...dados)))
}
