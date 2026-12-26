import type { EstadoDaVoz, PessoaNaVoz } from '../../../compartilhado/api'

/**
 * Diz qual amigo está ligando. Ele continua na sala por alguns segundos depois que a pessoa desliga, à espera de ela
 * voltar, e isso não é outra ligação. Por isso, cada entrada dele na sala toca só até ser atendida ou recusada, em
 * qualquer aparelho da pessoa.
 */
export class Campainha {
  private chamadas: EstadoDaVoz['chamadas'] = []
  /** Pelo amigo, a última entrada dele que não toca mais. */
  private readonly respondidas = new Map<string, number>()

  receber({ chamadas }: EstadoDaVoz): void {
    this.chamadas = chamadas
    for (const { amigo, pessoas } of chamadas) if (pessoas.some((p) => p.eu)) this.atender(amigo, pessoas)
  }

  /** A pessoa está na sala com o amigo. */
  atender(amigo: string, pessoas: PessoaNaVoz[]): void {
    const entrada = pessoas.find((p) => p.id === amigo)?.entrou
    // Um aviso atrasado não pode apagar uma entrada mais nova.
    if (entrada !== undefined) this.respondidas.set(amigo, Math.max(entrada, this.respondidas.get(amigo) ?? 0))
  }

  recusar(amigo: string): void {
    this.atender(amigo, this.chamadas.find((c) => c.amigo === amigo)?.pessoas ?? [])
  }

  get ligando(): string | null {
    const toca = ({ amigo, pessoas }: EstadoDaVoz['chamadas'][number]) => {
      const entrada = pessoas.find((p) => p.id === amigo)?.entrou
      return entrada !== undefined && !pessoas.some((p) => p.eu) && entrada > (this.respondidas.get(amigo) ?? 0)
    }
    return this.chamadas.find(toca)?.amigo ?? null
  }
}
