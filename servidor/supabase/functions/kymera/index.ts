import { criarServidor, PREFIXO } from './servidor.ts'

const variavel = (nome: string): string => {
  const valor = Deno.env.get(nome)
  if (!valor) throw new Error(`Falta ${nome}.`)
  return valor
}

/** Chave que o próprio Supabase cria e guarda. Trocá-la no painel desconecta todo mundo. */
const { default: segredo } = JSON.parse(variavel('SUPABASE_SECRET_KEYS')) as Record<string, string>

const app = criarServidor({
  chaveSteam: Deno.env.get('STEAM_CHAVE') ?? '',
  segredo: segredo ?? '',
  enderecoPublico: Deno.env.get('ENDERECO_PUBLICO') || `${variavel('SUPABASE_URL')}/functions/v1${PREFIXO}`
})

Deno.serve((pedido) => app.fetch(pedido))
