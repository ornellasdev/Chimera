import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Cofre } from './conta'
import type { DadosDoRetro, GuardaDoRetro } from './retro'

/** Guarda a conta do RetroAchievements em um arquivo, com a chave no cofre do sistema. */
export function guardarRetroEm(arquivo: string, cofre: Cofre): GuardaDoRetro {
  return {
    async ler() {
      let texto: string
      try {
        texto = readFileSync(arquivo, 'utf8')
      } catch (erro) {
        if ((erro as NodeJS.ErrnoException).code === 'ENOENT') return null
        throw erro
      }
      const { versao: _, ...dados } = JSON.parse(texto) as DadosDoRetro & { versao: number }
      return { ...dados, chave: await cofre.decifrar(dados.chave) }
    },
    async gravar(dados) {
      const conteudo = JSON.stringify({ versao: 1, ...dados, chave: await cofre.cifrar(dados.chave) })
      mkdirSync(dirname(arquivo), { recursive: true })
      writeFileSync(`${arquivo}.tmp`, conteudo, { mode: 0o600 })
      renameSync(`${arquivo}.tmp`, arquivo)
    },
    async apagar() {
      rmSync(arquivo, { force: true })
    }
  }
}
