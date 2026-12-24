import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { PonteDoOverlay } from '../compartilhado/overlay'
import type { CANAIS_DA_PAGINA } from '../main/overlay/janelas'

// Um preload isolado precisa caber em um arquivo só, então os nomes são escritos de novo e o tipo os confere.
const CANAIS: typeof CANAIS_DA_PAGINA = { estado: 'overlay:estado', sinal: 'overlay:sinal', pedido: 'overlay:pedido' }

function ouvir<T>(canal: string, avisar: (dados: T) => void): () => void {
  const receber = (_: IpcRendererEvent, dados: T) => avisar(dados)
  ipcRenderer.on(canal, receber)
  return () => ipcRenderer.off(canal, receber)
}

const ponte: PonteDoOverlay = {
  pedir: (pedido) => ipcRenderer.send(CANAIS.pedido, pedido),
  aoReceberEstado: (avisar) => ouvir(CANAIS.estado, avisar),
  aoReceberSinal: (avisar) => ouvir(CANAIS.sinal, avisar)
}

contextBridge.exposeInMainWorld('overlay', ponte)
