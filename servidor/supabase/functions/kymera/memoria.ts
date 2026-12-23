/** Guarda respostas por pouco tempo, para não repetir consultas à Steam. */
export class Memoria<T> {
  readonly #itens = new Map<string, { valor: Promise<T>; vence: number }>()
  readonly #validadeMs: number
  readonly #limite: number

  constructor(validadeMs: number, limite = 1000) {
    this.#validadeMs = validadeMs
    this.#limite = limite
  }

  obter(chave: string, buscar: () => Promise<T>): Promise<T> {
    const guardado = this.#itens.get(chave)
    if (guardado && guardado.vence > Date.now()) return guardado.valor

    const item = { valor: buscar(), vence: Date.now() + this.#validadeMs }
    this.#itens.delete(chave)
    this.#itens.set(chave, item)
    // Uma falha não fica guardada.
    item.valor.catch(() => {
      if (this.#itens.get(chave) === item) this.#itens.delete(chave)
    })
    if (this.#itens.size > this.#limite) this.#itens.delete(this.#itens.keys().next().value!)
    return item.valor
  }
}
