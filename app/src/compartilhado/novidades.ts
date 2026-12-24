import type { VersaoAnterior } from './api'

/** Itens de uma lista em Markdown, como a de `build/novidades.md`. */
export function lerItens(texto: string): string[] {
  return texto
    .split('\n')
    .filter((linha) => linha.startsWith('- '))
    .map((linha) => linha.slice(2).trim())
}

/** Versões de um Markdown com um título `# 0.18.0` antes de cada lista, como `build/historico.md`. */
export function lerVersoes(texto: string): VersaoAnterior[] {
  return texto
    .split(/^# /m)
    .slice(1)
    .map((parte) => ({ versao: parte.split('\n', 1)[0]!.trim(), itens: lerItens(parte) }))
}
