import type { ChildProcess } from 'node:child_process'
import type { Resultado } from '../compartilhado/api'

interface Sessao {
  /** Momento da última contagem já gravada, em milissegundos. */
  contadoAte: number
  /** Hora em que o jogo abriu. */
  desde: number
}

interface Opcoes {
  /** Grava o tempo jogado desde a última contagem. */
  registrar: (id: string, segundos: number, quando: Date) => Resultado
  aoMudar: () => void
  /** O jogo fechou. */
  aoTerminar?: (id: string, desde: number) => void
  relogio?: () => number
}

const MENSAGENS: Record<string, string> = {
  EACCES: 'O arquivo do jogo não tem permissão para ser executado.',
  ENOENT: 'O jogo não foi encontrado. Ele pode ter sido movido ou desinstalado.',
  SEM_EMULADOR: 'O programa que abre este jogo não foi encontrado. Ele pode ter sido movido ou desinstalado.',
  SEM_WINE: 'Este é um programa de Windows. Instale o umu-launcher ou o Wine para abri-lo no Linux.'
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

  get algumaAberta(): boolean {
    return this.abertas.size > 0
  }

  /** O jogo aberto por último entre os que continuam abertos. */
  get atual(): string | undefined {
    return [...this.abertas.keys()].at(-1)
  }

  /** Passa a contar um jogo que já está aberto. */
  comecar(id: string): void {
    this.abertas.set(id, { contadoAte: this.relogio(), desde: Date.now() })
    this.opcoes.registrar(id, 0, new Date())
    this.opcoes.aoMudar()
  }

  terminar(id: string): void {
    const sessao = this.abertas.get(id)
    if (!sessao) return
    this.contar(id)
    this.abertas.delete(id)
    this.opcoes.aoMudar()
    this.opcoes.aoTerminar?.(id, sessao.desde)
  }

  /**
   * `continuar` é chamado quando o processo fecha, porque ele pode só ter aberto o jogo de verdade.
   * Responde `true` depois de esse outro programa fechar, ou `false` se não havia nenhum.
   */
  abrir(id: string, iniciar: () => ChildProcess, continuar?: () => Promise<boolean>): Promise<Resultado> {
    if (this.abertas.has(id)) return Promise.resolve({ ok: false, erro: 'Esse jogo já está aberto.' })

    // Reserva a vaga antes de iniciar, para dois cliques não abrirem o jogo duas vezes.
    this.abertas.set(id, { contadoAte: this.relogio(), desde: Date.now() })

    return new Promise((responder) => {
      const falhar = (erro: NodeJS.ErrnoException) => {
        if (!this.abertas.delete(id)) return
        console.error(`Não foi possível abrir o jogo ${id}:`, erro)
        this.opcoes.aoMudar()
        responder({
          ok: false,
          erro: MENSAGENS[erro.code ?? ''] ?? 'Não foi possível abrir o jogo.'
        })
      }

      let processo: ChildProcess
      try {
        processo = iniciar()
      } catch (erro) {
        falhar(erro as NodeJS.ErrnoException)
        return
      }
      processo.once('error', falhar)
      processo.once('spawn', () => {
        this.comecar(id)
        responder({ ok: true })
      })
      processo.once('exit', () => this.fechou(id, continuar))
    })
  }

  /** O programa fechou. Com `continuar`, a sessão só termina quando não houver outro no lugar dele. */
  fechou(id: string, continuar?: () => Promise<boolean>): void {
    if (continuar) void this.esperarOutro(id, continuar)
    else this.terminar(id)
  }

  private async esperarOutro(id: string, continuar: () => Promise<boolean>): Promise<void> {
    const sessao = this.abertas.get(id)
    if (!sessao) return
    this.contar(id)
    const havia = await continuar()
    // Outra conta pode ter entrado durante a espera e aberto o mesmo jogo.
    if (this.abertas.get(id) !== sessao) return
    // Sem outro programa, a espera não foi tempo de jogo.
    if (!havia) sessao.contadoAte = this.relogio()
    this.terminar(id)
  }

  /** Grava o tempo de todos os jogos abertos. Chamado de tempos em tempos e ao fechar o Kymera. */
  contarTodas(): void {
    if (this.abertas.size === 0) return
    for (const id of this.abertas.keys()) this.contar(id)
    this.opcoes.aoMudar()
  }

  /** Grava o tempo até aqui e para de contar. Os jogos continuam abertos. */
  esquecer(): void {
    this.contarTodas()
    this.abertas.clear()
  }

  private contar(id: string): void {
    const sessao = this.abertas.get(id)
    if (!sessao) return
    const agora = this.relogio()
    const segundos = (agora - sessao.contadoAte) / 1000
    if (this.opcoes.registrar(id, segundos, new Date()).ok) {
      sessao.contadoAte = agora
    }
  }
}
