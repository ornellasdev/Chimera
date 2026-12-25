/** Onde a verificação foi feita. Um token de um lugar não vale no outro. */
export type Acao = 'entrar' | 'email'

/** Diz se o token veio de uma pessoa. Cada um vale uma vez, por 5 minutos. */
export type Porteiro = (token: unknown, acao: Acao) => Promise<boolean>

const ESPERA_MS = 10_000

/**
 * Turnstile, do Cloudflare. Sem resposta dele, ninguém passa.
 * https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
 */
export function criarPorteiro(segredo: string, dominio: string, buscar: typeof fetch = fetch): Porteiro {
  return async (token, acao) => {
    if (typeof token !== 'string' || !token || token.length > 2048) return false
    try {
      const resposta = await buscar('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body: new URLSearchParams({ secret: segredo, response: token }),
        signal: AbortSignal.timeout(ESPERA_MS)
      })
      if (!resposta.ok) throw new Error(`resposta ${resposta.status}`)
      const { success, action, hostname, 'error-codes': erros }: any = await resposta.json()
      if (success === true && action === acao && hostname === dominio) return true
      console.error('Turnstile: recusado', JSON.stringify({ action, hostname, erros }))
    } catch (erro) {
      console.error('Turnstile:', erro)
    }
    return false
  }
}
