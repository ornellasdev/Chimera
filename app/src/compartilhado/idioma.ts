import { INGLES } from './ingles'

/** Os idiomas do Kymera. Os textos são escritos em português no código, e `ingles.ts` tem a tradução de cada um. */
export const IDIOMAS = { pt: 'Português (Brasil)', en: 'English' } as const
export type Idioma = keyof typeof IDIOMAS

/** Um texto com tradução. Escrever um sem tradução é um erro de tipo. */
export type Texto = keyof typeof INGLES

type Marcadores<T extends string> = T extends `${string}{${infer Nome}}${infer Resto}` ? Nome | Marcadores<Resto> : never
type Valor = string | number | null | undefined
type Valores<T extends string> = [Marcadores<T>] extends [never] ? [] : [valores: Record<Marcadores<T>, Valor>]

export const ehIdioma = (valor: unknown): valor is Idioma => typeof valor === 'string' && Object.hasOwn(IDIOMAS, valor)

/** O idioma de quem ainda não escolheu um. */
export const idiomaDoSistema = (sistema: string): Idioma => (/^pt\b/i.test(sistema) ? 'pt' : 'en')

/**
 * Vale para a janela inteira e não muda enquanto ela está aberta, porque muitos textos são lidos uma vez só.
 * Trocar de idioma recarrega a janela.
 */
let atual: Idioma = 'pt'

export function definirIdioma(idioma: Idioma): void {
  atual = idioma
}

export const idioma = (): Idioma => atual

/** Como escrever datas e números. */
export const localidade = (): string => (atual === 'en' ? 'en-US' : 'pt-BR')

const preencher = (texto: string, valores?: Record<string, Valor>) =>
  valores ? texto.replace(/\{(\w+)\}/g, (_, nome: string) => String(valores[nome])) : texto

/**
 * O texto no idioma da pessoa. Em `{nome}`, entra o valor com esse nome. O que vem depois de `|`
 * não aparece: separa um texto que em inglês muda com o lugar, como `Sair|servidor`.
 */
export function t<T extends Texto>(texto: T, ...[valores]: Valores<T>): string {
  return preencher(atual === 'en' ? INGLES[texto] : texto.split('|', 1)[0]!, valores)
}
