import { Buffer } from 'node:buffer'
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto'
import { Hono } from 'hono'
import type { Variaveis } from './contas.ts'
import { montarEndereco, type Chaves } from './provedores.ts'
import type { Selo } from './selo.ts'

/** Só os arquivos que o próprio Kymera criou no Drive da pessoa. */
const ESCOPO = 'https://www.googleapis.com/auth/drive.file'
const ESPERA_MS = 15_000

/** Chave de acesso ao Drive, que vale cerca de uma hora. */
export interface Acesso {
  acesso: string
  segundos: number
}

export interface GoogleDrive {
  endereco(volta: string, estado: string): string
  /** `null` se o código não serve mais, e sem `renovacao` se a pessoa desmarcou a permissão. */
  trocar(codigo: string, volta: string): Promise<(Acesso & { renovacao: string | null }) | null>
  /** `null` se a pessoa tirou a permissão ou se ela venceu. */
  renovar(renovacao: string): Promise<Acesso | null>
}

/** https://developers.google.com/identity/protocols/oauth2/web-server */
export function criarGoogleDrive({ id, segredo }: Chaves, buscar: typeof fetch = fetch): GoogleDrive {
  const pedir = async (dados: Record<string, string>): Promise<any> => {
    const resposta = await buscar('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({ ...dados, client_id: id, client_secret: segredo }),
      signal: AbortSignal.timeout(ESPERA_MS)
    })
    const corpo: any = await resposta.json().catch(() => null)
    if (resposta.ok) return corpo
    if (corpo?.error === 'invalid_grant') return null
    // A mensagem não leva a resposta, que pode ter chaves.
    throw new Error(`Google Drive: resposta ${resposta.status}`)
  }
  const ler = (corpo: any): Acesso => ({ acesso: String(corpo.access_token), segundos: Number(corpo.expires_in) || 0 })
  return {
    endereco: (volta, estado) =>
      // Sem o `consent`, o Google só manda a renovação na primeira vez.
      `${montarEndereco('https://accounts.google.com/o/oauth2/v2/auth', id, volta, estado, ESCOPO)}` +
      `&access_type=offline&prompt=${encodeURIComponent('consent select_account')}`,
    async trocar(codigo, volta) {
      const corpo = await pedir({ grant_type: 'authorization_code', code: codigo, redirect_uri: volta })
      if (!corpo) return null
      const permitido = String(corpo.scope ?? '').split(' ').includes(ESCOPO)
      return { ...ler(corpo), renovacao: permitido && corpo.refresh_token ? String(corpo.refresh_token) : null }
    },
    async renovar(renovacao) {
      const corpo = await pedir({ grant_type: 'refresh_token', refresh_token: renovacao })
      return corpo && ler(corpo)
    }
  }
}

interface Opcoes {
  google: GoogleDrive
  selo: Selo
  segredo: string
  volta: string
}

/**
 * Rotas que ligam o Google Drive. Os saves vão direto do aplicativo ao Google, e nada fica no banco:
 * o aplicativo guarda a renovação cifrada, que só este servidor abre e só para a mesma conta.
 */
export function criarDrive({ google, selo, segredo, volta }: Opcoes) {
  const chave = createHmac('sha256', segredo).update('drive').digest()

  const fechar = (renovacao: string, pessoa: string): string => {
    const inicio = randomBytes(12)
    const cifra = createCipheriv('aes-256-gcm', chave, inicio).setAAD(Buffer.from(pessoa))
    const dados = Buffer.concat([cifra.update(renovacao, 'utf8'), cifra.final()])
    return Buffer.concat([inicio, cifra.getAuthTag(), dados]).toString('base64url')
  }
  const abrir = (texto: string, pessoa: string): string | null => {
    try {
      const bytes = Buffer.from(texto, 'base64url')
      const cifra = createDecipheriv('aes-256-gcm', chave, bytes.subarray(0, 12), { authTagLength: 16 })
      cifra.setAAD(Buffer.from(pessoa)).setAuthTag(bytes.subarray(12, 28))
      return Buffer.concat([cifra.update(bytes.subarray(28)), cifra.final()]).toString('utf8')
    } catch {
      return null
    }
  }

  const app = new Hono<{ Variables: Variaveis }>()
  const falhou = (erro: unknown) => {
    console.error(erro)
    return Response.json({ erro: 'O Google não respondeu. Tente de novo em alguns minutos.' }, { status: 502 })
  }

  app.post('/drive', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const pedido = selo.ler('drive', String(corpo?.codigo ?? ''))
    const desafio = createHash('sha256').update(String(corpo?.verificador ?? '')).digest('base64url')
    if (!pedido || pedido.desafio !== desafio) {
      return c.json({ erro: 'A permissão do Google venceu. Tente de novo.' }, 400)
    }
    const { id } = await c.get('conta')()
    try {
      const recebido = await google.trocar(pedido.codigo!, volta)
      if (!recebido) return c.json({ erro: 'A permissão do Google venceu. Tente de novo.' }, 400)
      const { renovacao, ...acesso } = recebido
      if (!renovacao) {
        return c.json({ erro: 'Falta a permissão do Google Drive. Tente de novo e marque a opção que o Google mostra.' }, 400)
      }
      return c.json({ ...acesso, renovacao: fechar(renovacao, id) })
    } catch (erro) {
      return falhou(erro)
    }
  })

  /** 409 diz ao aplicativo que é preciso ligar o Drive de novo. */
  app.post('/drive/renovar', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const renovacao = abrir(String(corpo?.renovacao ?? ''), (await c.get('conta')()).id)
    try {
      const acesso = renovacao && (await google.renovar(renovacao))
      return acesso ? c.json(acesso) : c.json({ erro: 'O Google Drive foi desligado. Ligue de novo na aba Saves.' }, 409)
    } catch (erro) {
      return falhou(erro)
    }
  })

  return app
}
