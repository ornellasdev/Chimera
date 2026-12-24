import { constants, copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/** Nomes que o aplicativo, e a pasta de dados dele, já tiveram. O mais novo vem primeiro. */
export const NOMES_ANTIGOS = ['Kimera', 'Chimera']

/**
 * Traz a biblioteca de quem usou o aplicativo com um nome antigo. Copia só uma vez, da primeira
 * pasta que tiver uma, e deixa as pastas antigas como estão.
 */
export function trazerDadosAntigos(antigas: string[], nova: string): void {
  // Depois do login, a biblioteca leva o nome da conta.
  if (existsSync(nova) && readdirSync(nova).some((nome) => nome.startsWith('biblioteca'))) return
  const antiga = antigas.find((pasta) => existsSync(join(pasta, 'biblioteca.json')))
  if (!antiga) return
  for (const nome of ['biblioteca.json', 'janela.json']) {
    try {
      mkdirSync(nova, { recursive: true })
      copyFileSync(join(antiga, nome), join(nova, nome), constants.COPYFILE_EXCL)
    } catch (erro) {
      const { code } = erro as NodeJS.ErrnoException
      if (code !== 'ENOENT' && code !== 'EEXIST') console.error(`Não foi possível trazer ${nome}:`, erro)
    }
  }
}
