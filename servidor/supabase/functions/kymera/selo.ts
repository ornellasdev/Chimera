import { Buffer } from 'node:buffer'
import { createHmac, timingSafeEqual } from 'node:crypto'

/** Para que serve o texto assinado. Impede que um código de login seja aceito como sessão. */
export type Uso = 'estado' | 'codigo' | 'sessao' | 'drive'

/** Assina e confere textos curtos com prazo de validade, sem precisar de banco de dados. */
export class Selo {
  readonly #segredo: string

  constructor(segredo: string) {
    if (segredo.length < 32) throw new Error('SEGREDO precisa ter pelo menos 32 caracteres.')
    this.#segredo = segredo
  }

  criar(uso: Uso, dados: Record<string, string>, validadeSegundos: number, agora = Date.now()): string {
    const vence = Math.floor(agora / 1000) + validadeSegundos
    const corpo = Buffer.from(JSON.stringify({ ...dados, vence })).toString('base64url')
    return `${corpo}.${this.#assinar(uso, corpo).toString('base64url')}`
  }

  /** Devolve os dados, ou `null` se o texto foi alterado, venceu ou serve para outro uso. */
  ler(uso: Uso, texto: string, agora = Date.now()): Record<string, string> | null {
    const [corpo, assinatura, sobra] = texto.split('.')
    if (!corpo || !assinatura || sobra !== undefined) return null
    const recebida = Buffer.from(assinatura, 'base64url')
    const esperada = this.#assinar(uso, corpo)
    if (recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) return null
    const { vence, ...dados } = JSON.parse(Buffer.from(corpo, 'base64url').toString())
    return vence > agora / 1000 ? dados : null
  }

  #assinar(uso: Uso, corpo: string): Buffer {
    return createHmac('sha256', this.#segredo).update(`${uso}.${corpo}`).digest()
  }
}
