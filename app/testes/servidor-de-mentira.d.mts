export function criarServidor(): Promise<{
  endereco: string
  /** Com `true`, a lista de jogos falha, como quando a Steam recusa o pedido. */
  steamFora: boolean
  /** A ligação do RetroAchievements que está na conta. */
  retro: { usuario: string; chave: string } | null
  consultas: string[][]
  pedirAmizade(nome: string): void
  presencas: { estado: string; jogo: { nome: string; appId: string | null } | null }[]
  fechar(): void
}>
