import { Buffer } from 'node:buffer'

/** Quem entrou, segundo o provedor. */
export interface Identidade {
  sujeito: string
  /** Texto que ajuda a própria pessoa a reconhecer o login. */
  rotulo: string | null
  /** Sugestão de nome, que a pessoa pode trocar. */
  nome: string | null
}

export interface Chaves {
  id: string
  segredo: string
}

/** Login por OAuth 2.0. O segredo do Kymera nunca passa pelo navegador. */
export interface Provedor {
  /** Nome que aparece nas mensagens. */
  nome: string
  endereco(volta: string, estado: string): string
  /** Troca o código que veio do navegador por quem entrou. Falha se o provedor não confirmar. */
  identificar(codigo: string, volta: string): Promise<Identidade>
}

const ESPERA_MS = 15_000

const texto = (valor: unknown): string | null => (typeof valor === 'string' && valor ? valor : null)

/** A mensagem de erro não leva a resposta, que pode ter chaves. */
async function pedir(buscar: typeof fetch, url: string, opcoes: RequestInit): Promise<any> {
  const resposta = await buscar(url, { ...opcoes, signal: AbortSignal.timeout(ESPERA_MS) })
  if (!resposta.ok) throw new Error(`${new URL(url).host} respondeu ${resposta.status}`)
  return resposta.json()
}

export function montarEndereco(base: string, id: string, volta: string, estado: string, escopo: string): string {
  const parametros = new URLSearchParams({
    client_id: id,
    redirect_uri: volta,
    response_type: 'code',
    scope: escopo,
    state: estado
  })
  return `${base}?${parametros}`
}

/** https://developers.google.com/identity/openid-connect/openid-connect */
export function criarGoogle({ id, segredo }: Chaves, buscar: typeof fetch = fetch): Provedor {
  return {
    nome: 'Google',
    endereco: (volta, estado) =>
      // Mostra a escolha de conta mesmo para quem só tem uma aberta.
      `${montarEndereco('https://accounts.google.com/o/oauth2/v2/auth', id, volta, estado, 'openid profile')}&prompt=select_account`,
    async identificar(codigo, volta) {
      const { id_token } = await pedir(buscar, 'https://oauth2.googleapis.com/token', {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: codigo,
          redirect_uri: volta,
          client_id: id,
          client_secret: segredo
        })
      })
      // O token veio direto do Google por HTTPS, então a assinatura não precisa ser conferida.
      const dados = JSON.parse(Buffer.from(String(id_token).split('.')[1] ?? '', 'base64url').toString())
      const sujeito = texto(dados.sub)
      const emissor = ['https://accounts.google.com', 'accounts.google.com'].includes(dados.iss)
      if (!sujeito || !emissor || dados.aud !== id || !(dados.exp > Date.now() / 1000)) {
        throw new Error('O Google mandou uma identidade inválida')
      }
      return { sujeito, rotulo: texto(dados.name), nome: texto(dados.given_name) }
    }
  }
}

/** https://dev.epicgames.com/docs/web-api-ref/authentication */
export function criarEpic(
  { id, segredo, implantacao }: Chaves & { implantacao?: string },
  buscar: typeof fetch = fetch
): Provedor {
  const API = 'https://api.epicgames.dev/epic/oauth/v2'
  return {
    nome: 'Epic Games',
    endereco: (volta, estado) =>
      montarEndereco('https://www.epicgames.com/id/authorize', id, volta, estado, 'basic_profile'),
    async identificar(codigo, volta) {
      const { access_token } = await pedir(buscar, `${API}/token`, {
        method: 'POST',
        headers: { Authorization: `Basic ${Buffer.from(`${id}:${segredo}`).toString('base64')}` },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: codigo,
          redirect_uri: volta,
          ...(implantacao && { deployment_id: implantacao })
        })
      })
      const dados = await pedir(buscar, `${API}/userInfo`, { headers: { Authorization: `Bearer ${access_token}` } })
      const sujeito = texto(dados.sub)
      if (!sujeito) throw new Error('A Epic não disse quem entrou')
      const nome = texto(dados.preferred_username)
      return { sujeito, rotulo: nome, nome }
    }
  }
}
