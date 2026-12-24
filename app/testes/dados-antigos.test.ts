import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { trazerDadosAntigos } from '../src/main/dados-antigos'

let pasta: string
let antiga: string
let nova: string

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'dados-'))
  antiga = join(pasta, 'Antiga')
  nova = join(pasta, 'Nova')
  mkdirSync(antiga)
  writeFileSync(join(antiga, 'biblioteca.json'), 'antiga')
})
afterEach(() => rmSync(pasta, { recursive: true, force: true }))

const ler = (de: string) => readFileSync(join(de, 'biblioteca.json'), 'utf8')

it('copia a biblioteca antiga e mantém o original', () => {
  trazerDadosAntigos([join(pasta, 'nada'), antiga], nova)
  expect(ler(nova)).toBe('antiga')
  expect(ler(antiga)).toBe('antiga')
})

it('prefere a pasta mais nova', () => {
  const doMeio = join(pasta, 'Meio')
  mkdirSync(doMeio)
  writeFileSync(join(doMeio, 'biblioteca.json'), 'do meio')
  trazerDadosAntigos([doMeio, antiga], nova)
  expect(ler(nova)).toBe('do meio')
})

it('não traz a biblioteca antiga de volta depois que ela ficou com uma conta', () => {
  mkdirSync(nova)
  writeFileSync(join(nova, 'biblioteca-ana.json'), 'da Ana')
  trazerDadosAntigos([antiga], nova)
  expect(existsSync(join(nova, 'biblioteca.json'))).toBe(false)
})

it('nunca troca uma biblioteca que já existe', () => {
  mkdirSync(nova)
  writeFileSync(join(nova, 'biblioteca.json'), 'nova')
  trazerDadosAntigos([join(pasta, 'nada'), antiga], nova)
  expect(ler(nova)).toBe('nova')
})

it('não reclama quando não há nada para trazer', () => {
  const erro = vi.spyOn(console, 'error')
  trazerDadosAntigos([join(pasta, 'nada')], nova)
  expect(erro).not.toHaveBeenCalled()
})
