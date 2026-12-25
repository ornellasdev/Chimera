import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import type { Banco } from '../supabase/functions/kymera/banco.ts'

export const pg = new PGlite()

/** Banco de verdade, na memória, com o mesmo papel que o Supabase usa para a chave secreta. */
export const banco: Banco = async (funcao, parametros) => {
  const nomes = Object.keys(parametros)
  const lista = nomes.map((nome, i) => `${nome} => $${i + 1}`).join(', ')
  const { rows } = await pg.query<{ r: unknown }>(`select public.${funcao}(${lista}) as r`, Object.values(parametros))
  return rows[0]?.r || null
}

/** Aplica as migrações em ordem. `antesDe` roda antes do arquivo com esse final. */
export async function montarBanco(antesDe: Record<string, () => Promise<unknown>> = {}): Promise<void> {
  // Como no Supabase, o que nasce em `public` já vem aberto para todos os papéis.
  await pg.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    create schema storage;
    create table storage.buckets (id text primary key, name text not null, public boolean, file_size_limit bigint,
      allowed_mime_types text[]);`)
  const pasta = new URL('../supabase/migrations/', import.meta.url)
  for (const arquivo of readdirSync(pasta).sort()) {
    await antesDe[arquivo.replace(/^\d+_/, '')]?.()
    await pg.exec(readFileSync(new URL(arquivo, pasta), 'utf8'))
  }
}

export const limparBanco = () =>
  pg.exec('reset role; truncate public.pessoas, public.codigos_email cascade; set role service_role')
