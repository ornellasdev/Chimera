export function criarServidor(): Promise<{
  endereco: string
  consultas: string[][]
  presencas: { estado: string; jogo: { nome: string; appId: string | null } | null }[]
  fechar(): void
}>
