import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { CANAIS, type ApiChimera, type JogoNaTela } from '../compartilhado/api'

const api: ApiChimera = {
  infoApp: () => ipcRenderer.invoke(CANAIS.infoApp),
  listarJogos: () => ipcRenderer.invoke(CANAIS.listarJogos),
  escolherExecutavel: () => ipcRenderer.invoke(CANAIS.escolherExecutavel),
  adicionarJogo: (nome, executavel) => ipcRenderer.invoke(CANAIS.adicionarJogo, nome, executavel),
  renomearJogo: (id, nome) => ipcRenderer.invoke(CANAIS.renomearJogo, id, nome),
  removerJogo: (id) => ipcRenderer.invoke(CANAIS.removerJogo, id),
  abrirJogo: (id) => ipcRenderer.invoke(CANAIS.abrirJogo, id),
  importarSteam: () => ipcRenderer.invoke(CANAIS.importarSteam),
  aoMudarJogos: (avisar) => {
    const ouvir = (_: IpcRendererEvent, jogos: JogoNaTela[]) => avisar(jogos)
    ipcRenderer.on(CANAIS.jogosMudaram, ouvir)
    return () => ipcRenderer.off(CANAIS.jogosMudaram, ouvir)
  }
}

contextBridge.exposeInMainWorld('chimera', api)
