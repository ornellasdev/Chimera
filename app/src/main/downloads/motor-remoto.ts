import { join } from 'node:path'
import { utilityProcess, type UtilityProcess } from 'electron'
import { limparAmbiente } from '../comando'
import type { AvisoDoMotor, Motor, PedidoDeDownload, TorrentAberto } from './motor'
import type { Pedido, Resposta } from './processo'

interface Espera {
  pronto: (valor: unknown) => void
  falhar: (erro: Error) => void
}

/** Tempo para avisar os outros de que a pessoa saiu, antes de o processo fechar. */
const DESCANSO_MS = 5000

/**
 * Leva os pedidos ao processo dos torrents. Ele só fica aberto enquanto há o que baixar, enviar ou
 * procurar, para o Kymera não aparecer na rede dos torrents sem motivo.
 */
export class MotorRemoto implements Motor {
  private processo: UtilityProcess | null = null
  private descanso: NodeJS.Timeout | null = null
  private ultimo = 0
  private readonly esperas = new Map<number, Espera>()
  private readonly ativos = new Set<string>()

  constructor(private readonly aoAvisar: (aviso: AvisoDoMotor) => void) {}

  abrir(origem: Uint8Array | string): Promise<TorrentAberto> {
    return this.pedir('abrir', origem)
  }

  async desistir(): Promise<void> {
    if (this.processo) await this.pedir('desistir')
  }

  comecar(pedido: PedidoDeDownload): Promise<void> {
    this.ativos.add(pedido.id)
    return this.pedir('comecar', pedido)
  }

  async mudarCompartilhar(id: string, sim: boolean): Promise<void> {
    if (this.ativos.has(id)) await this.pedir('mudarCompartilhar', id, sim)
  }

  async parar(id: string): Promise<void> {
    if (!this.ativos.delete(id)) return
    await this.pedir('parar', id)
  }

  private pedir<T>(acao: keyof Motor, ...dados: unknown[]): Promise<T> {
    const processo = this.ligar()
    const numero = ++this.ultimo
    return new Promise<T>((pronto, falhar) => {
      this.esperas.set(numero, { pronto: pronto as (valor: unknown) => void, falhar })
      processo.postMessage({ numero, acao, dados } satisfies Pedido)
    }).finally(() => this.descansar())
  }

  private ligar(): UtilityProcess {
    if (this.descanso) clearTimeout(this.descanso)
    this.descanso = null
    if (this.processo) return this.processo
    const processo = utilityProcess.fork(join(__dirname, 'torrents.js'), [], {
      serviceName: 'Kymera Downloads',
      env: limparAmbiente(process.env) as Record<string, string>
    })
    processo.on('message', (mensagem: Resposta | { aviso: AvisoDoMotor }) => {
      if ('aviso' in mensagem) return this.avisou(mensagem.aviso)
      const espera = this.esperas.get(mensagem.numero)
      this.esperas.delete(mensagem.numero)
      if ('codigo' in mensagem) espera?.falhar(Object.assign(new Error(mensagem.codigo), { code: mensagem.codigo }))
      else espera?.pronto(mensagem.valor)
    })
    processo.on('exit', () => {
      if (this.processo !== processo) return
      this.processo = null
      const parados = [...this.ativos]
      this.ativos.clear()
      for (const { falhar } of this.esperas.values()) falhar(new Error('O processo dos torrents fechou.'))
      this.esperas.clear()
      for (const id of parados) this.aoAvisar({ tipo: 'falhou', id, codigo: 'DESCONHECIDO' })
    })
    return (this.processo = processo)
  }

  private avisou(aviso: AvisoDoMotor): void {
    if (aviso.tipo === 'falhou') this.ativos.delete(aviso.id)
    this.aoAvisar(aviso)
    this.descansar()
  }

  private descansar(): void {
    if (this.ativos.size > 0 || this.esperas.size > 0 || this.descanso || !this.processo) return
    this.descanso = setTimeout(() => {
      const { processo } = this
      this.descanso = null
      // Sem isto, o fechamento pareceria uma falha.
      this.processo = null
      processo?.kill()
    }, DESCANSO_MS)
  }
}
