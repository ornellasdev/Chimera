import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Itens de uma lista em Markdown, como a de `build/novidades.md`. */
export function lerItens(texto: string): string[] {
  return texto
    .split('\n')
    .filter((linha) => linha.startsWith('- '))
    .map((linha) => linha.slice(2).trim())
}

/** Lembra de qual versão a pessoa já viu as novidades. */
export class NovidadesVistas {
  private readonly arquivo: string

  constructor(
    pasta: string,
    private readonly versao: string
  ) {
    this.arquivo = join(pasta, 'novidades.json')
    // Para quem acabou de instalar, tudo é novo: não há o que contar.
    const jaUsou = ['biblioteca.json', 'janela.json'].some((nome) => existsSync(join(pasta, nome)))
    if (!existsSync(this.arquivo) && !jaUsou) this.marcar()
  }

  get faltaMostrar(): boolean {
    try {
      const { vista } = JSON.parse(readFileSync(this.arquivo, 'utf8')) as { vista?: unknown }
      return vista !== this.versao
    } catch {
      return true
    }
  }

  marcar(): void {
    try {
      writeFileSync(this.arquivo, JSON.stringify({ vista: this.versao }))
    } catch (erro) {
      console.error('Não foi possível guardar a versão vista:', erro)
    }
  }
}
