import { constants, copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

/** Nome do aplicativo, e da pasta de dados dele, até a versão 0.3.0. */
export const NOME_ANTIGO = 'Chimera'

/**
 * Traz a biblioteca de quem usou o aplicativo com o nome antigo. Copia só uma vez e deixa a pasta
 * antiga como está.
 */
export function trazerDadosAntigos(antiga: string, nova: string): void {
  if (existsSync(join(nova, 'biblioteca.json'))) return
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
