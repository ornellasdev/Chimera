import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { it } from 'node:test'

const PASTA = new URL('../supabase/functions/kymera/', import.meta.url)

/** O Node e o Deno dos testes têm o `Buffer` em qualquer arquivo, mas o do Supabase não: lá, usar sem importar falha. */
it('importa o Buffer em todo arquivo do servidor que o usa', () => {
  const arquivos = readdirSync(PASTA).filter((nome) => nome.endsWith('.ts'))
  assert.ok(arquivos.length > 0)
  const semImportar = arquivos.filter((nome) => {
    const codigo = readFileSync(new URL(nome, PASTA), 'utf8')
    return /\bBuffer\b/.test(codigo) && !codigo.includes("import { Buffer } from 'node:buffer'")
  })
  assert.deepEqual(semImportar, [])
})
