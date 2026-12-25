// Acha, em uma tela em inglês, o que ficou em português. Serve ao computador e ao celular.
import { INGLES } from '../src/compartilhado/ingles.ts'

/** Os textos da tela, com os que só um leitor de tela lê. */
export const lerTela = (pagina) =>
  pagina.evaluate(() => {
    const textos = []
    const passo = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (passo.nextNode()) {
      if (!passo.currentNode.parentElement.closest('svg, style, [hidden]')) textos.push(passo.currentNode.data)
    }
    for (const elemento of document.querySelectorAll('[aria-label], [title], [placeholder], [alt]')) {
      for (const nome of ['aria-label', 'title', 'placeholder', 'alt']) textos.push(elemento.getAttribute(nome) ?? '')
    }
    return [...new Set(textos.map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => /\p{L}{2}/u.test(t)))]
  })

/** Cada texto em português, com os valores no lugar de `{nome}`. Os muito curtos servem em qualquer frase. */
const moldes = Object.entries(INGLES)
  .filter(([texto, ingles]) => texto !== ingles && texto.replace(/\{\w+\}/g, '').trim().length > 3)
  .map(([texto]) => texto.split('|')[0])
  .map((texto) => new RegExp(`^${texto.split(/\{\w+\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?')}$`))
const traducoes = new Set(Object.values(INGLES))

export const acharPortugues = (textos) => textos.filter((texto) => !traducoes.has(texto) && moldes.some((molde) => molde.test(texto)))
