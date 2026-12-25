import type { LucideIcon } from 'lucide-react'
import { normalizar } from './formato'

/** Uma categoria das Configurações, no computador e no celular. */
export interface Categoria<Id extends string = string> {
  id: Id
  nome: string
  icone: LucideIcon
  /** Os títulos do que há dentro dela, na ordem da tela. */
  partes: string[]
  /** Outras palavras que levam a ela na busca. */
  palavras?: string
  /** Um aviso curto ao lado do nome. */
  aviso?: string
}

export interface GrupoDeCategorias<Id extends string = string> {
  nome: string
  categorias: Categoria<Id>[]
}

/** As categorias que têm todas as palavras da busca. Os grupos vazios somem. */
export function procurarCategorias<Id extends string>(grupos: GrupoDeCategorias<Id>[], busca: string): GrupoDeCategorias<Id>[] {
  const palavras = normalizar(busca).split(/\s+/).filter(Boolean)
  return grupos
    .map((grupo) => ({
      ...grupo,
      categorias: grupo.categorias.filter(({ nome, partes, palavras: outras = '' }) => {
        const texto = normalizar([nome, ...partes, outras].join(' '))
        return palavras.every((p) => texto.includes(p))
      })
    }))
    .filter((grupo) => grupo.categorias.length > 0)
}
