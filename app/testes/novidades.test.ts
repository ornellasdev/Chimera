import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import notas from '../build/novidades.md?raw'
import { lerItens } from '../src/compartilhado/novidades'
import { NovidadesVistas } from '../src/main/novidades'

const novaPasta = () => mkdtempSync(join(tmpdir(), 'kymera-novidades-'))

it('traz as novidades da versão que vai ser publicada', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
  expect(notas.split('\n')[0]?.trim(), 'atualize build/novidades.md junto com a versão').toBe(`# ${version}`)
  expect(lerItens(notas).length).toBeGreaterThan(0)
})

it('mostra uma vez a quem atualizou', () => {
  const pasta = novaPasta()
  writeFileSync(join(pasta, 'janela.json'), '{}')
  expect(new NovidadesVistas(pasta, '0.11.0').faltaMostrar).toBe(true)
  new NovidadesVistas(pasta, '0.11.0').marcar()
  expect(new NovidadesVistas(pasta, '0.11.0').faltaMostrar).toBe(false)
  expect(new NovidadesVistas(pasta, '0.12.0').faltaMostrar).toBe(true)
})

it('não mostra a quem acabou de instalar', () => {
  const pasta = novaPasta()
  expect(new NovidadesVistas(pasta, '0.11.0').faltaMostrar).toBe(false)
  expect(new NovidadesVistas(pasta, '0.12.0').faltaMostrar).toBe(true)
})
