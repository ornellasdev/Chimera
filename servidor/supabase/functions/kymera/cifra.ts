import { Buffer } from 'node:buffer'
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'

/** Cifra textos que só este servidor abre. O `uso` separa as chaves, e o `dono` só abre o que é dele. */
export function criarCifra(segredo: string, uso: string) {
  const chave = createHmac('sha256', segredo).update(uso).digest()
  return {
    fechar(texto: string, dono = ''): string {
      const inicio = randomBytes(12)
      const cifra = createCipheriv('aes-256-gcm', chave, inicio).setAAD(Buffer.from(dono))
      const dados = Buffer.concat([cifra.update(texto, 'utf8'), cifra.final()])
      return Buffer.concat([inicio, cifra.getAuthTag(), dados]).toString('base64url')
    },
    /** `null` se o texto foi alterado, é de outro dono ou veio de outro segredo. */
    abrir(texto: string, dono = ''): string | null {
      try {
        const bytes = Buffer.from(texto, 'base64url')
        const cifra = createDecipheriv('aes-256-gcm', chave, bytes.subarray(0, 12), { authTagLength: 16 })
        cifra.setAAD(Buffer.from(dono)).setAuthTag(bytes.subarray(12, 28))
        return Buffer.concat([cifra.update(bytes.subarray(28)), cifra.final()]).toString('utf8')
      } catch {
        return null
      }
    }
  }
}
