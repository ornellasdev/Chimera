import { contextBridge, ipcRenderer } from 'electron'
import { CANAIS, type ApiChimera } from '../compartilhado/api'

const api: ApiChimera = {
  infoApp: () => ipcRenderer.invoke(CANAIS.infoApp)
}

contextBridge.exposeInMainWorld('chimera', api)
