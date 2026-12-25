export const CHAVE: string
export function criarRetro(): {
  feitas: number
  ultima: Date
  jogandoEm: Date
  antigas: { Date: string; AchievementID: number; Title: string; GameID: number }[]
  status: number
  pedidos: string[]
  responder(endereco: string): { status: number; corpo: unknown }
}
