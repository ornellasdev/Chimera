import type { AtualizacaoNaTela, Resultado } from '../compartilhado/api'
import { lerItens } from '../compartilhado/novidades'

export interface VersaoNova {
  versao: string
  /** Lista em Markdown. */
  notas: string
}

/** Baixa e instala. Muda conforme o sistema e a forma de instalação. */
export interface Motor {
  /** O sistema pede a senha para instalar. */
  pedeSenha: boolean
  procurar(): Promise<VersaoNova | null>
  baixar(aoProgredir: (porcento: number) => void): Promise<void>
  /** Instala e abre a versão nova. */
  instalar(): Promise<void>
}

/** Erro com uma mensagem para a pessoa. */
export class ErroAtualizacao extends Error {}

interface Opcoes {
  /** `null` quando esta cópia não se atualiza sozinha. */
  motor: Motor | null
  jogoAberto: () => boolean
  aoMudar: () => void
}

/** Conduz a atualização: procurar, baixar e instalar, um passo de cada vez. */
export class Atualizacao {
  private estado: AtualizacaoNaTela['estado']
  private nova: VersaoNova | null = null
  private progresso = 0

  constructor(private readonly opcoes: Opcoes) {
    this.estado = opcoes.motor ? 'parada' : 'indisponivel'
  }

  naTela(): AtualizacaoNaTela {
    return {
      estado: this.estado,
      versao: this.nova?.versao ?? null,
      novidades: lerItens(this.nova?.notas ?? ''),
      progresso: this.progresso,
      pedeSenha: this.opcoes.motor?.pedeSenha ?? false
    }
  }

  async procurar(): Promise<Resultado> {
    const { motor } = this.opcoes
    if (!motor || !['parada', 'em-dia', 'disponivel'].includes(this.estado)) return { ok: true }
    const antes = this.estado
    this.mudar('procurando')
    try {
      this.nova = await motor.procurar()
      this.mudar(this.nova ? 'disponivel' : 'em-dia')
      return { ok: true }
    } catch (erro) {
      this.mudar(antes)
      return falhar(erro, 'Não foi possível procurar atualizações. Confira a internet.')
    }
  }

  async baixar(): Promise<Resultado> {
    const { motor } = this.opcoes
    if (!motor || this.estado !== 'disponivel') return { ok: true }
    this.progresso = 0
    this.mudar('baixando')
    try {
      await motor.baixar((porcento) => {
        const inteiro = Math.floor(porcento)
        if (inteiro === this.progresso) return
        this.progresso = inteiro
        this.opcoes.aoMudar()
      })
      this.mudar('pronta')
      return { ok: true }
    } catch (erro) {
      this.mudar('disponivel')
      return falhar(erro, 'Não foi possível baixar a atualização. Tente de novo.')
    }
  }

  async instalar(): Promise<Resultado> {
    const { motor } = this.opcoes
    if (!motor || this.estado !== 'pronta') return { ok: true }
    // Ao reiniciar, o Kymera deixaria de contar as horas do jogo.
    if (this.opcoes.jogoAberto()) {
      return { ok: false, erro: 'Feche o jogo aberto antes de atualizar.' }
    }
    this.mudar('instalando')
    try {
      await motor.instalar()
      return { ok: true }
    } catch (erro) {
      this.mudar('pronta')
      return falhar(erro, 'Não foi possível instalar a atualização.')
    }
  }

  private mudar(estado: AtualizacaoNaTela['estado']): void {
    this.estado = estado
    this.opcoes.aoMudar()
  }
}

function falhar(erro: unknown, mensagem: string): Resultado {
  if (erro instanceof ErroAtualizacao) return { ok: false, erro: erro.message }
  console.error(mensagem, erro)
  return { ok: false, erro: mensagem }
}
