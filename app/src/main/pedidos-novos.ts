/** Quem cancela e pede de novo não faz o aviso tocar sem parar. */
const DESCANSO_MS = 10 * 60_000

/** Separa os pedidos de amizade que acabaram de chegar dos que a pessoa já podia ver. No computador e no celular. */
export class PedidosNovos {
  private conhecidos: Set<string> | null = null
  private readonly avisados = new Map<string, number>()

  /** Os que merecem um aviso. Na primeira lista, todos já estavam lá. */
  receber<P extends { id: string }>(recebidos: P[]): P[] {
    const antes = this.conhecidos
    this.conhecidos = new Set(recebidos.map((p) => p.id))
    if (!antes) return []
    const agora = Date.now()
    const novos = recebidos.filter(({ id }) => !antes.has(id) && agora - (this.avisados.get(id) ?? -Infinity) >= DESCANSO_MS)
    for (const { id } of novos) this.avisados.set(id, agora)
    return novos
  }

  /** A próxima lista volta a ser a primeira. */
  esquecer(): void {
    this.conhecidos = null
  }
}
