import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { montarBanco, pg } from './banco-de-teste.ts'

before(() => montarBanco())

/** Cada DELETE e UPDATE do texto, até o ponto e vírgula ou o parêntese que o fecha, sem o que vem dentro de outros. */
function mudancas(texto: string): string[] {
  const limpo = texto.replace(/--.*$/gm, '').replace(/'(?:[^']|'')*'/g, "''")
  return [...limpo.matchAll(/\b(?:delete\s+from|update)\s+(?:only\s+)?public\.\w+/gi)].map(({ index }) => {
    let fundo = 0
    let comando = ''
    for (const letra of limpo.slice(index)) {
      if (letra === ')') fundo--
      if (fundo < 0 || (fundo === 0 && letra === ';')) break
      if (fundo === 0) comando += letra
      if (letra === '(') fundo++
    }
    return comando
  })
}

// Pela API, o Supabase recusa DELETE e UPDATE sem WHERE (safeupdate). O banco dos testes aceitaria.
test('nenhuma função apaga ou muda uma tabela sem WHERE', async () => {
  const { rows } = await pg.query<{ nome: string; texto: string }>(
    `select proname as nome, prosrc as texto from pg_proc where pronamespace = 'public'::regnamespace`
  )
  const todas = rows.flatMap(({ nome, texto }) => mudancas(texto).map((comando) => ({ nome, comando })))
  assert.ok(todas.length > 30, `só ${todas.length} comandos encontrados`)
  assert.deepEqual(todas.filter(({ comando }) => !/\bwhere\b/i.test(comando)), [])
})
