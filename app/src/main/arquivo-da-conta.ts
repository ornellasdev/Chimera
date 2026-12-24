import { existsSync, renameSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Arquivo de uma conta neste computador, para uma pessoa não ver o que é da outra. O arquivo sem
 * dono, das versões até a 0.19.0, passa para a primeira conta aberta. Sem conta, vale ele mesmo.
 */
export function arquivoDaConta(pasta: string, nome: string, conta: string | null): string {
  const semDono = join(pasta, `${nome}.json`)
  if (!conta || !/^[\w-]{1,64}$/.test(conta)) return semDono
  const daConta = join(pasta, `${nome}-${conta}.json`)
  if (existsSync(semDono) && !existsSync(daConta)) {
    try {
      renameSync(semDono, daConta)
    } catch (erro) {
      console.error(`Não foi possível passar ${nome} para a conta:`, erro)
      return semDono
    }
  }
  return daConta
}
