/** Itens de uma lista em Markdown, como a de `build/novidades.md`. */
export function lerItens(texto: string): string[] {
  return texto
    .split('\n')
    .filter((linha) => linha.startsWith('- '))
    .map((linha) => linha.slice(2).trim())
}
