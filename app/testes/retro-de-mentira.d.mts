export const CHAVE: string
export function criarRetro(): {
  feitas: number
  ultima: Date
  jogandoEm: Date
  status: number
  pedidos: string[]
  responder(endereco: string): { status: number; corpo: unknown }
}
