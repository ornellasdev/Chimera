export interface Vdf {
  [chave: string]: string | Vdf
}

/** Lê o formato de texto KeyValues, usado pela Steam. As chaves ficam em minúsculas. */
export function lerVdf(texto: string): Vdf {
  const pedacos = texto.matchAll(/"((?:\\.|[^"\\])*)"|([{}])|\/\/[^\n]*/g)
  const raiz: Vdf = Object.create(null)
  const pilha: Vdf[] = [raiz]
  let chave: string | null = null

  for (const [, citado, chaveta] of pedacos) {
    const atual = pilha.at(-1)!
    if (citado !== undefined) {
      const valor = citado.replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c === 't' ? '\t' : c))
      if (chave === null) chave = valor.toLowerCase()
      else {
        atual[chave] = valor
        chave = null
      }
    } else if (chaveta === '{') {
      if (chave === null) throw new Error('VDF inválido: bloco sem nome')
      const bloco: Vdf = Object.create(null)
      atual[chave] = bloco
      pilha.push(bloco)
      chave = null
    } else if (chaveta === '}') {
      if (pilha.length === 1 || chave !== null) throw new Error('VDF inválido: bloco mal fechado')
      pilha.pop()
    }
  }
  if (pilha.length !== 1) throw new Error('VDF inválido: bloco aberto')
  return raiz
}

/** Segue um caminho de blocos. Devolve `undefined` se algum não existir. */
export function blocoVdf(vdf: Vdf | undefined, ...caminho: string[]): Vdf | undefined {
  let atual = vdf
  for (const chave of caminho) {
    const proximo = atual?.[chave.toLowerCase()]
    if (typeof proximo !== 'object') return undefined
    atual = proximo
  }
  return atual
}

export function textoVdf(vdf: Vdf | undefined, chave: string): string | undefined {
  const valor = vdf?.[chave.toLowerCase()]
  return typeof valor === 'string' ? valor : undefined
}
