/** Envia o código de login para um endereço. */
export type Carteiro = (email: string, codigo: string) => Promise<void>

const ESPERA_MS = 15_000

/** Endereço em minúsculas, ou `null` se não parecer um e-mail. */
export function lerEmail(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  const email = valor.trim().toLowerCase()
  return email.length <= 254 && /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[a-z\d-]{2,}$/.test(email) ? email : null
}

/** https://resend.com/docs/api-reference/emails/send-email */
export function criarCarteiro(chave: string, remetente: string, buscar: typeof fetch = fetch): Carteiro {
  return async (email, codigo) => {
    const resposta = await buscar('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: remetente,
        to: [email],
        subject: `${codigo} é o seu código do Kymera`,
        text:
          `Seu código para entrar no Kymera é ${codigo}.\n\n` +
          'Ele vale por 10 minutos. Digite só no aplicativo Kymera e não passe para ninguém.\n\n' +
          'Se você não pediu este código, ignore este e-mail.'
      }),
      signal: AbortSignal.timeout(ESPERA_MS)
    })
    if (!resposta.ok) throw new Error(`Resend: resposta ${resposta.status}`)
  }
}
