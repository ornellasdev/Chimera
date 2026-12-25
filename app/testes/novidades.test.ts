import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import historico from '../build/historico.md?raw'
import notasEmIngles from '../build/novidades.en.md?raw'
import notas from '../build/novidades.md?raw'
import { lerItens, lerVersoes } from '../src/compartilhado/novidades'
import { NovidadesVistas } from '../src/main/novidades'

const novaPasta = () => mkdtempSync(join(tmpdir(), 'kymera-novidades-'))

it('traz as novidades da versão que vai ser publicada', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
  expect(notas.split('\n')[0]?.trim(), 'atualize build/novidades.md junto com a versão').toBe(`# ${version}`)
  expect(lerItens(notas).length).toBeGreaterThan(0)
  expect(notasEmIngles.split('\n')[0]?.trim(), 'atualize também build/novidades.en.md').toBe(`# ${version}`)
  expect(lerItens(notasEmIngles)).toHaveLength(lerItens(notas).length)
})

it('guarda no histórico todas as versões anteriores, sem pular nenhuma', () => {
  const versoes = [...lerVersoes(notas), ...lerVersoes(historico)]
  for (const { versao, itens } of versoes) expect(itens.length, versao).toBeGreaterThan(0)
  versoes.slice(1).forEach(({ versao: anterior }, i) => {
    const { versao } = versoes[i]!
    const [maior, menor, correcao] = versao.split('.').map(Number) as [number, number, number]
    const esperada =
      correcao > 0 ? `${maior}.${menor}.${correcao - 1}` : menor > 0 ? `${maior}.${menor - 1}.` : `${maior - 1}.`
    expect(anterior.startsWith(esperada), `passe as novidades antigas para build/historico.md: ${versao} veio depois de ${anterior}`).toBe(true)
  })
  expect(versoes.at(-1)?.versao).toBe('0.11.0')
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
