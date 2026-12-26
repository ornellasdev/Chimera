import { Buffer } from 'node:buffer'
import { createSign } from 'node:crypto'
import type { Banco } from './banco.ts'

const ESPERA_MS = 5_000
const PACOTE = 'br.com.ornsoft.kymera'
const ESCOPO = 'https://www.googleapis.com/auth/firebase.messaging'
/** Uma mensagem de ontem ainda interessa, mas uma chamada só enquanto toca. */
const VALIDADES = { mensagem: '86400s', chamada: '45s', amizade: '86400s' }

export type MotivoDeAcordar = keyof typeof VALIDADES

/** Dados públicos do projeto no Firebase, que o celular usa para se registrar. */
export interface AplicativoFirebase {
  projeto: string
  remetente: string
  app: string
  chave: string
}

/** Acorda o aplicativo no celular, sem dizer de quem é a mensagem, a chamada ou o pedido de amizade. O conteúdo ele busca aqui, com a sessão. */
export interface Despertador {
  aplicativo: AplicativoFirebase
  /** Falso se o aplicativo não existe mais nesse celular. */
  acordar(fid: string, tipo: MotivoDeAcordar): Promise<boolean>
}

/** Acorda os celulares da pessoa, para ela saber com o aplicativo fechado. */
export async function acordarPessoa(banco: Banco, despertador: Despertador | null, pessoa: string, tipo: MotivoDeAcordar) {
  if (!despertador) return
  try {
    const fids: string[] = await banco('listar_aparelhos', { p_pessoa: pessoa })
    await Promise.all(
      fids.map(async (fid) => {
        if (!(await despertador.acordar(fid, tipo))) await banco('esquecer_aparelho', { p_fid: fid })
      })
    )
  } catch (erro) {
    console.error('Despertador:', erro)
  }
}

/** `null` enquanto faltar alguma das duas configurações, ou se elas forem de projetos diferentes. */
export function criarDespertador(
  contaDeServico: string | undefined,
  googleServices: string | undefined,
  buscar: typeof fetch = fetch
): Despertador | null {
  if (!contaDeServico || !googleServices) return null
  let conta: { project_id: string; client_email: string; private_key: string }
  let aplicativo: AplicativoFirebase
  try {
    conta = JSON.parse(contaDeServico)
    const { project_info, client } = JSON.parse(googleServices)
    const nosso = client.find((c: any) => c.client_info.android_client_info.package_name === PACOTE)
    aplicativo = {
      projeto: project_info.project_id,
      remetente: project_info.project_number,
      app: nosso.client_info.mobilesdk_app_id,
      chave: nosso.api_key[0].current_key
    }
    if (conta.project_id !== aplicativo.projeto || !conta.private_key) throw new Error()
  } catch {
    // O erro original poderia levar um pedaço da chave para o registro.
    console.error('Firebase: FIREBASE_ACCOUNT ou FIREBASE_APP não têm o formato esperado.')
    return null
  }

  let acesso: { token: string; vence: number } | null = null
  /** https://developers.google.com/identity/protocols/oauth2/service-account */
  async function pedirAcesso(): Promise<string> {
    const agora = Math.floor(Date.now() / 1000)
    if (acesso && acesso.vence > agora) return acesso.token
    const parte = (valor: unknown) => Buffer.from(JSON.stringify(valor)).toString('base64url')
    const pedido = `${parte({ alg: 'RS256', typ: 'JWT' })}.${parte({
      iss: conta.client_email,
      scope: ESCOPO,
      aud: 'https://oauth2.googleapis.com/token',
      iat: agora,
      exp: agora + 3600
    })}`
    const assinatura = createSign('RSA-SHA256').update(pedido).sign(conta.private_key, 'base64url')
    const resposta = await buscar('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${pedido}.${assinatura}`
      }),
      signal: AbortSignal.timeout(ESPERA_MS)
    })
    if (!resposta.ok) throw new Error(`Google: resposta ${resposta.status}`)
    const { access_token, expires_in } = (await resposta.json()) as { access_token: string; expires_in: number }
    acesso = { token: access_token, vence: agora + expires_in - 300 }
    return access_token
  }

  return {
    aplicativo,
    async acordar(fid, tipo) {
      const resposta = await buscar(`https://fcm.googleapis.com/v1/projects/${conta.project_id}/messages:send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await pedirAcesso()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            fid,
            data: { tipo },
            // Com o celular desligado, vários avisos viram um só.
            android: { priority: 'HIGH', ttl: VALIDADES[tipo], collapseKey: tipo }
          }
        }),
        signal: AbortSignal.timeout(ESPERA_MS)
      })
      if (resposta.ok) return true
      const { error } = (await resposta.json().catch(() => ({}))) as { error?: { details?: { errorCode?: string }[] } }
      if (error?.details?.some((d) => d.errorCode === 'UNREGISTERED')) return false
      throw new Error(`Firebase: resposta ${resposta.status}`)
    }
  }
}
