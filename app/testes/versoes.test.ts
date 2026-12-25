import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

// No Windows, o Git troca as quebras de linha.
const ler = (caminho: string) =>
  readFileSync(new URL(`../../${caminho}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n')

test('o fluxo publica as versões onde o computador e o celular as procuram', () => {
  const [, dono, repositorio] = /owner: (\S+)\n\s+repo: (\S+)/.exec(ler('app/electron-builder.yml'))!
  const versoes = `${dono}/${repositorio}`
  expect(ler('.github/workflows/versao.yml')).toContain(`VERSOES: ${versoes}\n`)
  expect(ler('android/src/motor/atualizacao.ts')).toContain(`/repos/${versoes}/releases/latest'`)
  expect(ler('android/nativo/app/src/main/java/br/com/ornsoft/kymera/CelularPlugin.java')).toContain(
    `"https://github.com/${versoes}/releases/download/"`
  )
})
