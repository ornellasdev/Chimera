import { Mic, UserRound } from 'lucide-react'
import { expect, test } from 'vitest'
import { procurarCategorias, type GrupoDeCategorias } from '../src/renderer/src/categorias'

const GRUPOS: GrupoDeCategorias[] = [
  { nome: 'Sua conta', categorias: [{ id: 'conta', nome: 'Conta', icone: UserRound, partes: ['Formas de entrar'], palavras: 'login senha' }] },
  { nome: 'Aplicativo', categorias: [{ id: 'voz', nome: 'Voz e vídeo', icone: Mic, partes: ['Microfone, som e câmera'] }] }
]
const achar = (busca: string) => procurarCategorias(GRUPOS, busca).flatMap((g) => g.categorias.map((c) => c.id))

test('sem busca, todas as categorias aparecem', () => {
  expect(achar('  ')).toEqual(['conta', 'voz'])
})

test('a busca olha o nome, as partes e as outras palavras, sem acentos nem maiúsculas', () => {
  expect(achar('VIDEO')).toEqual(['voz'])
  expect(achar('camera')).toEqual(['voz'])
  expect(achar('login')).toEqual(['conta'])
})

test('todas as palavras precisam aparecer, e um grupo vazio some', () => {
  expect(achar('som voz')).toEqual(['voz'])
  expect(achar('som login')).toEqual([])
  expect(procurarCategorias(GRUPOS, 'login').map((g) => g.nome)).toEqual(['Sua conta'])
})
