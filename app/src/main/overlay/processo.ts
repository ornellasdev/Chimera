import { spawn, type ChildProcess } from 'node:child_process'
import { join } from 'node:path'
import { app, protocol } from 'electron'
import { PROTOCOLO_CAPA } from '../../compartilhado/api'
import { definirIdioma, ehIdioma, idioma } from '../../compartilhado/idioma'
import type { EstadoDoOverlay, JanelaDoOverlay, PedidoDoOverlay, SinalDoVideo } from '../../compartilhado/overlay'
import { Janelas, type Anfitriao, type AvisosDasJanelas } from './janelas'

const VARIAVEL = 'KYMERA_PROCESSO_DO_OVERLAY'
const VARIAVEL_DO_IDIOMA = 'KYMERA_IDIOMA'

type ParaOProcesso =
  | { tipo: 'mostrar'; estado: EstadoDoOverlay }
  | { tipo: 'alternar'; aberto?: boolean }
  | { tipo: 'sinalizar'; janela: JanelaDoOverlay; sinal: SinalDoVideo }
  | { tipo: 'imagem'; numero: number; dados: string | null; formato: string }

type DoProcesso =
  | { tipo: 'pronto' }
  | { tipo: 'pedir'; janela: JanelaDoOverlay; pedido: PedidoDoOverlay }
  | { tipo: 'abriu'; aberto: boolean }
  | { tipo: 'registrou'; livre: boolean }
  | { tipo: 'imagem'; numero: number; endereco: string }

/** O Kymera foi aberto só para mostrar as janelas do overlay. */
export const ehProcessoDoOverlay = () => process.env[VARIAVEL] === '1' && process.send !== undefined

/**
 * No Wayland, um programa não consegue ficar por cima dos outros nem ouvir um atalho. Pelo XWayland,
 * consegue. Como isso vale para o processo inteiro, só o overlay passa por ele.
 */
export class JanelasDeFora implements Anfitriao {
  private readonly processo: ChildProcess
  private pronto = false
  private ultimo: EstadoDoOverlay | null = null
  private abrirAoFicarPronto = false

  constructor(avisos: AvisosDasJanelas, imagem: (endereco: string) => Promise<Response>, aoCair: () => void) {
    const argumentos = [
      ...(app.isPackaged ? [] : [app.getAppPath()]),
      '--ozone-platform=x11',
      `--user-data-dir=${join(app.getPath('userData'), 'overlay')}`,
      ...(app.commandLine.hasSwitch('no-sandbox') ? ['--no-sandbox'] : [])
    ]
    this.processo = spawn(process.execPath, argumentos, {
      env: { ...process.env, [VARIAVEL]: '1', [VARIAVEL_DO_IDIOMA]: idioma() },
      stdio: ['ignore', 'inherit', 'inherit', 'ipc']
    })
    this.processo.on('message', (mensagem: DoProcesso) => {
      if (mensagem.tipo === 'pronto') this.comecar()
      else if (mensagem.tipo === 'pedir') avisos.aoPedir(mensagem.janela, mensagem.pedido)
      else if (mensagem.tipo === 'abriu') avisos.aoAbrir(mensagem.aberto)
      else if (mensagem.tipo === 'registrou') avisos.aoRegistrar(mensagem.livre)
      else void this.responderImagem(mensagem.numero, imagem(mensagem.endereco))
    })
    this.processo.once('error', (erro) => {
      console.error('Overlay:', erro)
      aoCair()
    })
    this.processo.once('exit', aoCair)
  }

  mostrar(estado: EstadoDoOverlay): void {
    this.ultimo = estado
    this.enviar({ tipo: 'mostrar', estado })
  }

  alternar(aberto?: boolean): void {
    if (this.pronto) this.enviar({ tipo: 'alternar', aberto })
    else this.abrirAoFicarPronto = aberto ?? !this.abrirAoFicarPronto
  }

  sinalizar(janela: JanelaDoOverlay, sinal: SinalDoVideo): void {
    this.enviar({ tipo: 'sinalizar', janela, sinal })
  }

  fechar(): void {
    this.processo.removeAllListeners('exit')
    this.processo.kill()
  }

  private comecar(): void {
    this.pronto = true
    if (this.ultimo) this.mostrar(this.ultimo)
    if (this.abrirAoFicarPronto) this.alternar(true)
  }

  private enviar(mensagem: ParaOProcesso): void {
    // O processo pode ter acabado de fechar.
    if (this.pronto && this.processo.connected) this.processo.send(mensagem, () => {})
  }

  private async responderImagem(numero: number, resposta: Promise<Response>): Promise<void> {
    const chegou = await resposta.catch(() => null)
    const bytes = chegou?.ok ? await chegou.arrayBuffer().catch(() => null) : null
    const dados = bytes ? Buffer.from(bytes).toString('base64') : null
    this.enviar({ tipo: 'imagem', numero, dados, formato: chegou?.headers.get('content-type') ?? 'image/jpeg' })
  }
}

/** O outro lado: as janelas de verdade, comandadas pelo Kymera. Fecha junto com ele. */
export async function rodarProcessoDoOverlay(): Promise<void> {
  const enviar = (mensagem: DoProcesso) => void process.send?.(mensagem)
  const escolhido = process.env[VARIAVEL_DO_IDIOMA]
  if (ehIdioma(escolhido)) definirIdioma(escolhido)
  const esperando = new Map<number, (resposta: Response) => void>()
  let numero = 0
  process.once('disconnect', () => app.exit())
  app.on('window-all-closed', () => app.exit())
  await app.whenReady()

  protocol.handle(PROTOCOLO_CAPA, (pedido) => {
    const este = ++numero
    enviar({ tipo: 'imagem', numero: este, endereco: pedido.url })
    return new Promise((responder) => esperando.set(este, responder))
  })
  const janelas = new Janelas({
    aoPedir: (janela, pedido) => enviar({ tipo: 'pedir', janela, pedido }),
    aoAbrir: (aberto) => enviar({ tipo: 'abriu', aberto }),
    aoRegistrar: (livre) => enviar({ tipo: 'registrou', livre })
  })
  process.on('message', (mensagem: ParaOProcesso) => {
    if (mensagem.tipo === 'mostrar') janelas.mostrar(mensagem.estado)
    else if (mensagem.tipo === 'alternar') janelas.alternar(mensagem.aberto)
    else if (mensagem.tipo === 'sinalizar') janelas.sinalizar(mensagem.janela, mensagem.sinal)
    else {
      const { dados, formato } = mensagem
      const resposta = dados ? new Response(Buffer.from(dados, 'base64'), { headers: { 'content-type': formato } }) : new Response(null, { status: 404 })
      esperando.get(mensagem.numero)?.(resposta)
      esperando.delete(mensagem.numero)
    }
  })
  enviar({ tipo: 'pronto' })
}
