import type { ChildProcess } from 'node:child_process'
import type { Resultado } from '../compartilhado/api'
import type { Biblioteca } from './biblioteca'

interface Sessao {
  /** Momento da última contagem já gravada, em milissegundos. */
  contadoAte: number
}

interface Opcoes {
  biblioteca: Biblioteca
  iniciar: (executavel: string) => ChildProcess
  aoMudar: () => void
  relogio?: () => number
}

const MENSAGENS: Record<string, string> = {
  EACCES: 'O arquivo do jogo não tem permissão para ser executado.',
  ENOENT: 'O jogo não foi encontrado. Ele pode ter sido movido ou desinstalado.',
  SEM_WINE: 'Este é um programa de Windows. Instale o Wine para abri-lo no Linux.'
}

/** Abre os jogos e soma o tempo enquanto o processo de cada um está aberto. */
export class Sessoes {
  private readonly abertas = new Map<string, Sessao>()
  private readonly relogio: () => number

  constructor(private readonly opcoes: Opcoes) {
    this.relogio = opcoes.relogio ?? (() => performance.now())
  }

  rodando(id: string): boolean {
    return this.abertas.has(id)
  }

  abrir(id: string): Promise<Resultado> {
    const { biblioteca, iniciar, aoMudar } = this.opcoes
    const jogo = biblioteca.buscar(id)
    if (!jogo) return Promise.resolve({ ok: false, erro: 'Esse jogo não está mais na biblioteca.' })
    if (this.abertas.has(id)) return Promise.resolve({ ok: false, erro: 'Esse jogo já está aberto.' })

    // Reserva a vaga antes de iniciar, para dois cliques não abrirem o jogo duas vezes.
    this.abertas.set(id, { contadoAte: this.relogio() })

    return new Promise((responder) => {
      const falhar = (erro: NodeJS.ErrnoException) => {
        if (!this.abertas.delete(id)) return
        console.error(`Não foi possível abrir ${jogo.executavel}:`, erro)
        aoMudar()
        responder({
          ok: false,
          erro: MENSAGENS[erro.code ?? ''] ?? 'Não foi possível abrir o jogo.'
        })
      }

      let processo: ChildProcess
      try {
        processo = iniciar(jogo.executavel)
      } catch (erro) {
        falhar(erro as NodeJS.ErrnoException)
        return
      }
      processo.once('error', falhar)
      processo.once('spawn', () => {
        this.abertas.set(id, { contadoAte: this.relogio() })
        biblioteca.registrarTempo(id, 0, new Date())
        aoMudar()
        responder({ ok: true })
      })
      processo.once('exit', () => {
        this.contar(id)
        this.abertas.delete(id)
        aoMudar()
      })
    })
  }

  /** Grava o tempo de todos os jogos abertos. Chamado de tempos em tempos e ao fechar o Chimera. */
  contarTodas(): void {
    if (this.abertas.size === 0) return
    for (const id of this.abertas.keys()) this.contar(id)
    this.opcoes.aoMudar()
  }

  private contar(id: string): void {
    const sessao = this.abertas.get(id)
    if (!sessao) return
    const agora = this.relogio()
    const segundos = (agora - sessao.contadoAte) / 1000
    if (this.opcoes.biblioteca.registrarTempo(id, segundos, new Date()).ok) {
      sessao.contadoAte = agora
    }
  }
}
