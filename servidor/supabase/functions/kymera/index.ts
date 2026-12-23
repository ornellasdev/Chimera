import { criarBanco } from './banco.ts'
import { criarServidor } from './servidor.ts'

const variavel = (nome: string): string => {
  const valor = Deno.env.get(nome)
  if (!valor) throw new Error(`Falta ${nome}.`)
  return valor
}

/** Chave que o próprio Supabase cria e guarda. Trocá-la no painel desconecta todo mundo. */
const { default: segredo } = JSON.parse(variavel('SUPABASE_SECRET_KEYS')) as Record<string, string>

const app = criarServidor({
  chaveSteam: Deno.env.get('STEAM_KEY') ?? '',
  segredo: segredo ?? '',
  enderecoPublico: Deno.env.get('ENDERECO_PUBLICO') || 'https://kymera.ornsoft.com.br/api',
  banco: criarBanco(variavel('SUPABASE_URL'), segredo ?? '')
})

Deno.serve((pedido) => app.fetch(pedido))
