import type { Idioma } from './idioma.ts'

/** Envia o código de login para um endereço. */
export type Carteiro = (email: string, codigo: string, idioma: Idioma) => Promise<void>

const ESPERA_MS = 15_000

/** Endereço em minúsculas, ou `null` se não parecer um e-mail. */
export function lerEmail(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  const email = valor.trim().toLowerCase()
  return email.length <= 254 && /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[a-z\d-]{2,}$/.test(email) ? email : null
}

const escrever: Record<Idioma, (codigo: string) => { subject: string; text: string }> = {
  pt: (codigo) => ({
    subject: `${codigo} é o seu código do Kymera`,
    text:
      `Seu código para entrar no Kymera é ${codigo}.\n\n` +
      'Ele vale por 10 minutos. Digite só no aplicativo Kymera e não passe para ninguém.\n\n' +
      'Se você não pediu este código, ignore este e-mail.'
  }),
  en: (codigo) => ({
    subject: `${codigo} is your Kymera code`,
    text:
      `Your code to sign in to Kymera is ${codigo}.\n\n` +
      'It is valid for 10 minutes. Enter it only in the Kymera app and do not share it with anyone.\n\n' +
      'If you did not ask for this code, ignore this email.'
  })
}

/** https://resend.com/docs/api-reference/emails/send-email */
export function criarCarteiro(chave: string, remetente: string, buscar: typeof fetch = fetch): Carteiro {
  return async (email, codigo, idioma) => {
    const resposta = await buscar('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: remetente,
        to: [email],
        ...escrever[idioma](codigo)
      }),
      signal: AbortSignal.timeout(ESPERA_MS)
    })
    if (!resposta.ok) throw new Error(`Resend: resposta ${resposta.status}`)
  }
}
