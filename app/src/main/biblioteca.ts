import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Jogo, Resultado } from '../compartilhado/api'

const TAMANHO_MAXIMO_NOME = 120
const OK: Resultado = { ok: true }
const falha = (erro: string): Resultado => ({ ok: false, erro })

function ehJogo(v: unknown): v is Jogo {
  if (typeof v !== 'object' || v === null) return false
  const j = v as Record<string, unknown>
  return (
    typeof j.id === 'string' &&
    typeof j.nome === 'string' &&
    typeof j.executavel === 'string' &&
    typeof j.segundosJogados === 'number' &&
    Number.isFinite(j.segundosJogados) &&
    (j.ultimaVez === null || typeof j.ultimaVez === 'string') &&
    typeof j.adicionadoEm === 'string'
  )
}

/** Lista de jogos guardada em um arquivo JSON neste computador. */
export class Biblioteca {
  private jogos: Jogo[]

  constructor(private readonly arquivo: string) {
    this.jogos = this.ler()
  }

  listar(): Jogo[] {
    return this.jogos.map((j) => ({ ...j }))
  }

  buscar(id: string): Jogo | undefined {
    return this.jogos.find((j) => j.id === id)
  }

  adicionar(nome: string, executavel: string): Resultado {
    const limpo = nome.trim()
    if (!limpo) return falha('Dê um nome ao jogo.')
    if (limpo.length > TAMANHO_MAXIMO_NOME) return falha('Esse nome é longo demais.')
    const repetido = this.jogos.find((j) => j.executavel === executavel)
    if (repetido) return falha(`Esse arquivo já está na biblioteca como "${repetido.nome}".`)

    return this.gravar([
      ...this.jogos,
      {
        id: randomUUID(),
        nome: limpo,
        executavel,
        segundosJogados: 0,
        ultimaVez: null,
        adicionadoEm: new Date().toISOString()
      }
    ])
  }

  renomear(id: string, nome: string): Resultado {
    const limpo = nome.trim()
    if (!limpo) return falha('Dê um nome ao jogo.')
    if (limpo.length > TAMANHO_MAXIMO_NOME) return falha('Esse nome é longo demais.')
    return this.alterar(id, () => ({ nome: limpo }))
  }

  remover(id: string): Resultado {
    if (!this.buscar(id)) return falha('Esse jogo não está mais na biblioteca.')
    return this.gravar(this.jogos.filter((j) => j.id !== id))
  }

  registrarTempo(id: string, segundos: number, quando: Date): Resultado {
    return this.alterar(id, (j) => ({
      segundosJogados: j.segundosJogados + Math.max(0, segundos),
      ultimaVez: quando.toISOString()
    }))
  }

  private alterar(id: string, mudar: (jogo: Jogo) => Partial<Jogo>): Resultado {
    if (!this.buscar(id)) return falha('Esse jogo não está mais na biblioteca.')
    return this.gravar(this.jogos.map((j) => (j.id === id ? { ...j, ...mudar(j) } : j)))
  }

  private ler(): Jogo[] {
    if (!existsSync(this.arquivo)) return []
    try {
      const dados: unknown = JSON.parse(readFileSync(this.arquivo, 'utf8'))
      const jogos = (dados as { jogos?: unknown } | null)?.jogos
      if (!Array.isArray(jogos) || !jogos.every(ehJogo)) throw new Error('formato inesperado')
      return jogos
    } catch (erro) {
      // Guarda o arquivo com problema em vez de apagá-lo na próxima gravação.
      const copia = `${this.arquivo}.com-erro-${Date.now()}`
      console.error(`Biblioteca ilegível, guardada em ${copia}:`, erro)
      renameSync(this.arquivo, copia)
      return []
    }
  }

  /** Grava em um arquivo temporário e troca, para uma queda não corromper a biblioteca. */
  private gravar(jogos: Jogo[]): Resultado {
    try {
      mkdirSync(dirname(this.arquivo), { recursive: true })
      const temporario = `${this.arquivo}.tmp`
      writeFileSync(temporario, JSON.stringify({ versao: 1, jogos }, null, 2))
      renameSync(temporario, this.arquivo)
    } catch (erro) {
      console.error('Não foi possível gravar a biblioteca:', erro)
      return falha('Não foi possível salvar a biblioteca neste computador.')
    }
    this.jogos = jogos
    return OK
  }
}
