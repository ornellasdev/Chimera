/** Chama uma função do banco de dados pelo nome. As funções ficam em `supabase/migrations`. */
export type Banco = (funcao: string, parametros: Record<string, unknown>) => Promise<any>

const ESPERA_MS = 10_000

/** Banco do Supabase. A chave é a secreta do projeto, que passa por cima das permissões. */
export function criarBanco(endereco: string, chave: string, buscar: typeof fetch = fetch): Banco {
  return async (funcao, parametros) => {
    const resposta = await buscar(`${endereco}/rest/v1/rpc/${funcao}`, {
      method: 'POST',
      headers: { apikey: chave, 'Content-Type': 'application/json' },
      body: JSON.stringify(parametros),
      signal: AbortSignal.timeout(ESPERA_MS)
    })
    const texto = await resposta.text()
    if (!resposta.ok) throw new Error(`Banco, ${funcao}: resposta ${resposta.status} ${texto.slice(0, 300)}`)
    // As funções sem retorno respondem vazio.
    return texto ? JSON.parse(texto) : null
  }
}
