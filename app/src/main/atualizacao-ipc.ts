import { app } from 'electron'
import historicoEmIngles from '../../build/historico.en.md?raw'
import historico from '../../build/historico.md?raw'
import notasEmIngles from '../../build/novidades.en.md?raw'
import notas from '../../build/novidades.md?raw'
import { CANAIS, type NovidadesNaTela } from '../compartilhado/api'
import { idioma } from '../compartilhado/idioma'
import { lerItens, lerVersoes } from '../compartilhado/novidades'
import { Atualizacao, INTERVALO_PROCURA_MS } from './atualizacao'
import { atender } from './canais'
import { enviarAPrincipal } from './janela-principal'
import { criarMotor } from './motor-atualizacao'
import { NovidadesVistas } from './novidades'

const PRIMEIRA_PROCURA_MS = 5_000

export function registrarAtualizacao(jogoAberto: () => boolean): void {
  const vistas = new NovidadesVistas(app.getPath('userData'), app.getVersion())
  const atualizacao = new Atualizacao({
    motor: criarMotor(),
    jogoAberto,
    aoMudar: () => enviarAPrincipal(CANAIS.atualizacaoMudou, atualizacao.naTela())
  })

  atender(CANAIS.verAtualizacao, () => atualizacao.naTela())
  atender(CANAIS.procurarAtualizacao, () => atualizacao.procurar())
  atender(CANAIS.baixarAtualizacao, () => atualizacao.baixar())
  atender(CANAIS.instalarAtualizacao, () => atualizacao.instalar())
  atender(
    CANAIS.verNovidades,
    (): NovidadesNaTela => ({
      versao: app.getVersion(),
      itens: lerItens(idioma() === 'en' ? notasEmIngles : notas),
      anteriores: lerVersoes(idioma() === 'en' ? historicoEmIngles : historico),
      mostrar: vistas.faltaMostrar
    })
  )
  atender(CANAIS.novidadesVistas, () => vistas.marcar())

  setTimeout(() => void atualizacao.procurar(), PRIMEIRA_PROCURA_MS)
  setInterval(() => void atualizacao.procurarDeNovo(), INTERVALO_PROCURA_MS)
  app.on('browser-window-focus', () => void atualizacao.procurarDeNovo())
}
