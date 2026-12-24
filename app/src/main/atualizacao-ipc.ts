import { app, BrowserWindow, ipcMain } from 'electron'
import historico from '../../build/historico.md?raw'
import notas from '../../build/novidades.md?raw'
import { CANAIS, type NovidadesNaTela } from '../compartilhado/api'
import { lerItens, lerVersoes } from '../compartilhado/novidades'
import { Atualizacao } from './atualizacao'
import { criarMotor } from './motor-atualizacao'
import { NovidadesVistas } from './novidades'

const PRIMEIRA_PROCURA_MS = 5_000
const INTERVALO_PROCURA_MS = 6 * 60 * 60_000

export function registrarAtualizacao(jogoAberto: () => boolean): void {
  const vistas = new NovidadesVistas(app.getPath('userData'), app.getVersion())
  const atualizacao = new Atualizacao({
    motor: criarMotor(),
    jogoAberto,
    aoMudar: () => {
      for (const janela of BrowserWindow.getAllWindows()) {
        if (!janela.isDestroyed()) janela.webContents.send(CANAIS.atualizacaoMudou, atualizacao.naTela())
      }
    }
  })

  ipcMain.handle(CANAIS.verAtualizacao, () => atualizacao.naTela())
  ipcMain.handle(CANAIS.procurarAtualizacao, () => atualizacao.procurar())
  ipcMain.handle(CANAIS.baixarAtualizacao, () => atualizacao.baixar())
  ipcMain.handle(CANAIS.instalarAtualizacao, () => atualizacao.instalar())
  ipcMain.handle(
    CANAIS.verNovidades,
    (): NovidadesNaTela => ({
      versao: app.getVersion(),
      itens: lerItens(notas),
      anteriores: lerVersoes(historico),
      mostrar: vistas.faltaMostrar
    })
  )
  ipcMain.handle(CANAIS.novidadesVistas, () => vistas.marcar())

  setTimeout(() => void atualizacao.procurar(), PRIMEIRA_PROCURA_MS)
  setInterval(() => void atualizacao.procurar(), INTERVALO_PROCURA_MS)
}
