export interface ArquivoDeMentira {
  id: string
  name: string
  trashed: boolean
  conteudo: Buffer
  appProperties: Record<string, string>
}

export function criarDrive(): Promise<{
  endereco: string
  email: string
  arquivos: Map<string, ArquivoDeMentira>
  copias(): ArquivoDeMentira[]
  repetirEm(pc: string, copia: ArquivoDeMentira): ArquivoDeMentira
  /** O próximo pedido que tiver `em` no caminho falha. */
  falhas: { em: string; status: number; motivo?: string }[]
  pedidos: string[]
  fechar(): void
}>
