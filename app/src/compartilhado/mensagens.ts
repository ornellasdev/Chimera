import { idioma, localidade } from './idioma'
import { INGLES } from './ingles'
import { MENSAGENS } from './mensagens-em-ingles'

const TODAS: Record<string, string> = { ...INGLES, ...MENSAGENS }

const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** As mensagens com valores, como as que dizem o nome de um jogo. */
let moldes: { molde: RegExp; ingles: string }[] | null = null
const lerMoldes = () =>
  Object.entries(MENSAGENS)
    .filter(([texto]) => texto.includes('{'))
    // As mais específicas primeiro: a de uma suspensão com motivo também serve na que não tem.
    .sort(([a], [b]) => b.length - a.length)
    .map(([texto, ingles]) => {
      const partes = texto.split(/\{(\w+)\}/).map((parte, i) => (i % 2 ? `(?<${parte}>[^]+?)` : escapar(parte)))
      return { molde: new RegExp(`^${partes.join('')}$`), ingles }
    })

/** O servidor escreve as datas em português. */
const traduzirValor = (valor: string) => {
  const data = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(valor)
  return data ? new Date(Number(data[3]), Number(data[2]) - 1, Number(data[1])).toLocaleDateString(localidade()) : valor
}

/** Uma mensagem que chegou pronta, no idioma da pessoa. Sem tradução, fica como veio. */
export function traduzirMensagem(mensagem: string): string {
  if (idioma() === 'pt') return mensagem
  if (Object.hasOwn(TODAS, mensagem)) return TODAS[mensagem]!
  moldes ??= lerMoldes()
  for (const { molde, ingles } of moldes) {
    const valores = molde.exec(mensagem)?.groups
    if (valores) return ingles.replace(/\{(\w+)\}/g, (_, nome: string) => traduzirValor(valores[nome]!))
  }
  return mensagem
}

const temErro = (dados: unknown): dados is { erro: string } =>
  typeof dados === 'object' && dados !== null && 'erro' in dados && typeof dados.erro === 'string'

/** Traduz o erro de uma resposta e, na lista de saves, o de cada jogo. O resto fica igual. */
export function traduzirErros<T>(dados: T): T {
  if (idioma() === 'pt' || typeof dados !== 'object' || dados === null) return dados
  const traduzidos = temErro(dados) ? { ...dados, erro: traduzirMensagem(dados.erro) } : dados
  if (!('jogos' in traduzidos) || !Array.isArray(traduzidos.jogos) || !traduzidos.jogos.some(temErro)) return traduzidos
  return { ...traduzidos, jogos: traduzidos.jogos.map((jogo: unknown) => traduzirErros(jogo)) }
}
