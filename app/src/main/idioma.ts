import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { definirIdioma, ehIdioma, idioma, idiomaDoSistema, type Idioma } from '../compartilhado/idioma'

const ARQUIVO = 'idioma.json'

function lerEscolhido(pasta: string): Idioma | null {
  try {
    const { idioma } = JSON.parse(readFileSync(join(pasta, ARQUIVO), 'utf8')) as { idioma?: unknown }
    return ehIdioma(idioma) ? idioma : null
  } catch {
    return null
  }
}

function guardar(pasta: string, idioma: Idioma): void {
  try {
    writeFileSync(join(pasta, ARQUIVO), JSON.stringify({ idioma }))
  } catch (erro) {
    console.error('Não foi possível guardar o idioma:', erro)
  }
}

/** Quem usava o Kymera antes do inglês continua em português. Quem chega agora começa no idioma do sistema. */
export function carregarIdioma(pasta: string, sistema: string): void {
  const escolhido = lerEscolhido(pasta)
  const jaUsava = ['biblioteca.json', 'janela.json'].some((nome) => existsSync(join(pasta, nome)))
  definirIdioma(escolhido ?? (jaUsava ? 'pt' : idiomaDoSistema(sistema)))
  if (!escolhido) guardar(pasta, idioma())
}

/** Devolve `false` se não há o que mudar. */
export function mudarIdioma(pasta: string, novo: unknown): boolean {
  if (!ehIdioma(novo) || novo === idioma()) return false
  definirIdioma(novo)
  guardar(pasta, novo)
  return true
}

/** O fim do endereço de cada janela, para a interface já começar no idioma certo. */
export const comIdioma = () => `idioma=${idioma()}`
