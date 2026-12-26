export function criarServidor(): Promise<{
  endereco: string
  /** Com `true`, a lista de jogos falha, como quando a Steam recusa o pedido. */
  steamFora: boolean
  consultas: string[][]
  pedirAmizade(nome: string): void
  presencas: { estado: string; jogo: { nome: string; appId: string | null } | null }[]
  fechar(): void
}>
