export function criarServidor(): Promise<{
  endereco: string
  consultas: string[][]
  fechar(): void
}>
