import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { arquivoDaConta } from '../src/main/arquivo-da-conta'

let pasta: string
beforeEach(() => (pasta = mkdtempSync(join(tmpdir(), 'conta-'))))
afterEach(() => rmSync(pasta, { recursive: true, force: true }))

it('entrega o arquivo sem dono à primeira conta, e nada dele às outras', () => {
  const semDono = join(pasta, 'biblioteca.json')
  writeFileSync(semDono, 'jogos')
  expect(arquivoDaConta(pasta, 'biblioteca', null)).toBe(semDono)
  const daAna = arquivoDaConta(pasta, 'biblioteca', 'ana')
  expect(readFileSync(daAna, 'utf8')).toBe('jogos')
  expect(existsSync(semDono)).toBe(false)
  expect(existsSync(arquivoDaConta(pasta, 'biblioteca', 'bia'))).toBe(false)
  expect(arquivoDaConta(pasta, 'biblioteca', 'ana')).toBe(daAna)
})

it('não troca o arquivo que a conta já tem', () => {
  writeFileSync(join(pasta, 'biblioteca-ana.json'), 'dela')
  writeFileSync(join(pasta, 'biblioteca.json'), 'outra')
  expect(readFileSync(arquivoDaConta(pasta, 'biblioteca', 'ana'), 'utf8')).toBe('dela')
})

it('não aceita uma conta que sairia da pasta', () => {
  expect(arquivoDaConta(pasta, 'biblioteca', '../fora')).toBe(join(pasta, 'biblioteca.json'))
})
