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

export const INTERVALO_PROCURA_MS = 15 * 60_000
/** Quem volta ao Kymera várias vezes seguidas não gasta o limite de consultas do GitHub, de 60 por hora. */
const ESPERA_ENTRE_PROCURAS_MS = 5 * 60_000

/** Conduz a atualização: procurar, baixar e instalar, um passo de cada vez. */
export class Atualizacao {
  private estado: AtualizacaoNaTela['estado']
  private nova: VersaoNova | null = null
  private progresso = 0
  private procurouEm = 0
  private busca: Promise<Resultado> | null = null
  /** A busca de agora foi a da abertura ou a pessoa pediu. */
  private pedida = false
  private avisar = false

  constructor(private readonly opcoes: Opcoes) {
    this.estado = opcoes.motor ? 'parada' : 'indisponivel'
  }

  naTela(): AtualizacaoNaTela {
    return {
      estado: this.estado,
      versao: this.nova?.versao ?? null,
      novidades: lerItens(this.nova?.notas ?? ''),
      progresso: this.progresso,
      pedeSenha: this.opcoes.motor?.pedeSenha ?? false,
      avisar: this.avisar
    }
  }

  /** A busca da abertura e a que a pessoa pede. */
  procurar(): Promise<Resultado> {
    this.pedida = true
    return this.buscar()
  }

  /** A de rotina e a de quem volta ao Kymera. A primeira é sempre a da abertura. */
  async procurarDeNovo(): Promise<void> {
    if (this.procurouEm === 0 || Date.now() - this.procurouEm < ESPERA_ENTRE_PROCURAS_MS) return
    await this.buscar()
  }

  private buscar(): Promise<Resultado> {
    this.busca ??= this.buscarAgora().finally(() => {
      this.busca = null
      this.pedida = false
    })
    return this.busca
  }

  private async buscarAgora(): Promise<Resultado> {
    const { motor } = this.opcoes
    if (!motor || !['parada', 'em-dia', 'disponivel'].includes(this.estado)) return { ok: true }
    this.procurouEm = Date.now()
    const antes = this.estado
    // Com uma versão já na tela, o botão dela não pode sumir enquanto a busca acontece.
    const durante = antes === 'disponivel' ? antes : 'procurando'
    if (durante !== antes) this.mudar(durante)
    try {
      const nova = await motor.procurar()
      // A pessoa pode ter começado o download no meio da busca.
      if (this.estado !== durante) return { ok: true }
      this.avisar = this.pedida || (this.avisar && nova?.versao === this.nova?.versao)
      this.nova = nova
      this.mudar(nova ? 'disponivel' : 'em-dia')
      return { ok: true }
    } catch (erro) {
      if (this.estado === 'procurando') this.mudar(antes)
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
