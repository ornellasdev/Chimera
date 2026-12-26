import type { ApiDosSaves, Resultado, SavesNaTela } from '@app/compartilhado/api'
import { somarTudo, type Total } from '@app/compartilhado/progresso'
import type { AcessoAoDrive, Resposta } from '@app/main/conta'
import { mostrarCopias, porJogo, type Copia } from '@app/main/saves/copias'
import { Drive, ErroDoDrive } from '@app/main/saves/drive'
import type { Guarda } from './guarda'
import { localidade, t } from '@app/compartilhado/idioma'

/** O celular só vê e apaga: o Android não deixa um aplicativo mexer nos arquivos dos jogos. */
export type ApiDosSavesNoCelular = Pick<ApiDosSaves, 'ver' | 'ligar' | 'cancelar' | 'desligar' | 'atualizar' | 'apagar'>

interface Permissao {
  /** Cifrada pelo servidor, que só a aceita da mesma conta. */
  renovacao: string
  email: string | null
}

interface Opcoes {
  guarda: Guarda
  buscar(url: string, opcoes?: RequestInit): Promise<Response>
  pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  /** Abre o Google. O resto acontece em `concluir`, mesmo que o Android feche o aplicativo. */
  abrirGoogle(): Promise<Resultado>
  cancelar(): Promise<void>
  aoMudar(saves: SavesNaTela): void
  /** Chegou o progresso dos jogos de fora da Steam. */
  aoMudarProgresso(): void
}

const SEM_CONTA = { ok: false, erro: t('Entre na sua conta primeiro.') } as const

/** Backups que os computadores da pessoa guardaram no Google Drive. */
export class Saves implements ApiDosSavesNoCelular {
  /** O servidor sabe pedir acesso ao Google Drive. `null` até ele responder. */
  private temDrive: boolean | null = null
  private conta: string | null = null
  private drive: Drive | null = null
  private email: string | null = null
  private livre: number | null = null
  private copias: Copia[] = []
  /** O que a pessoa fez nos jogos de fora da Steam, somando os computadores. */
  progresso: Total[] = []
  private erro: string | null = null
  private ligando = false
  private atualizando = false
  private pedido: Promise<Resultado> | null = null
  private pronto: Promise<void> = Promise.resolve()

  constructor(private readonly opcoes: Opcoes) {}

  /** Passa para a conta aberta. Nada de uma conta aparece na outra. */
  usarConta(conta: string | null): void {
    if (conta === this.conta) return
    this.conta = conta
    this.limpar()
    this.erro = null
    this.pronto = this.carregar(conta).catch((erro) => console.error('Saves:', erro))
    void this.pronto.then(() => {
      this.avisar()
      this.opcoes.aoMudarProgresso()
    })
  }

  saberDoDrive(tem: boolean): void {
    this.temDrive = tem
    this.avisar()
  }

  async ver(): Promise<SavesNaTela> {
    await this.pronto
    return this.naTela()
  }

  async ligar(): Promise<Resultado> {
    if (!this.conta) return SEM_CONTA
    const resultado = await this.opcoes.abrirGoogle()
    if (resultado.ok) this.mudarLigando(true)
    return resultado
  }

  async cancelar(): Promise<void> {
    await this.opcoes.cancelar()
    this.mudarLigando(false)
  }

  mudarLigando(ligando: boolean): void {
    if (this.ligando === ligando) return
    this.ligando = ligando
    this.avisar()
  }

  /** A pessoa voltou do Google com a permissão. */
  async concluir(comprovante: { codigo: string; verificador: string }): Promise<Resultado> {
    const { conta } = this
    if (!conta) return SEM_CONTA
    const resposta = await this.opcoes.pedir<AcessoAoDrive>('POST', '/drive', comprovante)
    if (!resposta.ok) return resposta
    if (conta !== this.conta) return SEM_CONTA
    const { acesso, segundos, renovacao } = resposta.dados
    this.limpar()
    this.drive = this.criarDrive(renovacao)
    this.drive.usar(acesso, segundos)
    await this.guardar(conta, { renovacao, email: null })
    return this.atualizar()
  }

  async desligar(): Promise<void> {
    if (this.conta) {
      await this.opcoes.guarda.apagar(chaveDe(this.conta))
      await this.opcoes.guarda.apagar(chaveDoProgresso(this.conta))
    }
    this.limpar()
    this.erro = null
    this.avisar()
    this.opcoes.aoMudarProgresso()
  }

  atualizar(): Promise<Resultado> {
    this.pedido ??= this.atualizarAgora().finally(() => (this.pedido = null))
    return this.pedido
  }

  /** Para quem abre ou volta ao Kymera. Sem o Drive ligado, não faz nada. */
  async atualizarSeLigado(): Promise<void> {
    await this.pronto
    if (this.drive) await this.atualizar()
  }

  private async atualizarAgora(): Promise<Resultado> {
    await this.pronto
    return this.tentar(async (drive, conta) => {
      this.atualizando = true
      this.avisar()
      try {
        const [copias, { email, livre }, progressos] = await Promise.all([
          drive.listar(),
          drive.conta(),
          // Sem ele, os saves aparecem do mesmo jeito, e fica valendo o progresso de antes.
          drive.lerProgressos().catch((erro) => void console.error('Progresso:', erro))
        ])
        // A pessoa pode ter trocado de conta ou desligado o Drive.
        if (drive !== this.drive) return
        if (email !== this.email) {
          const permissao = await this.lerPermissao(conta)
          if (drive !== this.drive || !permissao) return
          await this.guardar(conta, { ...permissao, email })
        }
        Object.assign(this, { copias, email, livre })
        if (progressos) {
          this.progresso = somarTudo(progressos.flatMap((p) => p.progresso ?? []))
          await this.opcoes.guarda.gravar(chaveDoProgresso(conta), this.progresso)
          this.opcoes.aoMudarProgresso()
        }
      } finally {
        this.atualizando = false
      }
    })
  }

  apagar(id: string): Promise<Resultado> {
    return this.tentar(async (drive) => {
      await drive.apagar(id)
      this.copias = this.copias.filter((c) => c.id !== id)
    })
  }

  private async tentar(fazer: (drive: Drive, conta: string) => Promise<void>): Promise<Resultado> {
    const { drive, conta } = this
    if (!drive || !conta) return { ok: false, erro: t('Ligue o Google Drive primeiro.') }
    try {
      await fazer(drive, conta)
      this.erro = null
      return { ok: true }
    } catch (erro) {
      if (!(erro instanceof ErroDoDrive)) console.error('Saves:', erro)
      const texto = erro instanceof ErroDoDrive ? erro.message : t('Algo deu errado. Tente de novo.')
      if (drive === this.drive) {
        if (erro instanceof ErroDoDrive && erro.desligado) await this.desligar()
        this.erro = texto
      }
      return { ok: false, erro: texto }
    } finally {
      this.avisar()
    }
  }

  private async carregar(conta: string | null): Promise<void> {
    const permissao = conta && (await this.lerPermissao(conta))
    const guardado = conta ? await this.opcoes.guarda.ler<Total[]>(chaveDoProgresso(conta)) : null
    if (!permissao || conta !== this.conta) return
    this.drive = this.criarDrive(permissao.renovacao)
    this.email = permissao.email
    this.progresso = guardado ?? []
  }

  private lerPermissao = (conta: string) => this.opcoes.guarda.ler<Permissao>(chaveDe(conta))
  private guardar = (conta: string, permissao: Permissao) => this.opcoes.guarda.gravar(chaveDe(conta), permissao)

  private criarDrive(renovacao: string): Drive {
    const { buscar, pedir } = this.opcoes
    return new Drive({ buscar, renovar: (valor) => pedir('POST', '/drive/renovar', { renovacao: valor }) }, renovacao)
  }

  private limpar(): void {
    Object.assign(this, { drive: null, email: null, livre: null, copias: [], progresso: [], atualizando: false, pedido: null })
  }

  private avisar(): void {
    this.opcoes.aoMudar(this.naTela())
  }

  private naTela(): SavesNaTela {
    const { temDrive, ligando, email, livre, atualizando, erro } = this
    const desligado = temDrive === null ? 'carregando' : temDrive ? 'desligado' : 'indisponivel'
    return {
      drive: ligando ? 'ligando' : this.drive ? 'ligado' : desligado,
      email,
      livre,
      automatico: false,
      atualizando,
      erro,
      jogos: [...porJogo(this.copias)]
        .map(([chave, copias]) => ({ chave, copias: mostrarCopias(copias, '', () => false) }))
        .map(({ chave, copias }) => ({
          chave,
          copias,
          nome: this.copias.find((c) => c.id === copias[0]!.id)!.nome,
          jogo: null,
          situacao: 'na-nuvem' as const,
          local: null,
          fazendo: null,
          erro: null,
          noRegistro: false,
          pasta: null
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, localidade()))
    }
  }
}

const chaveDe = (conta: string) => `drive-${conta}`
const chaveDoProgresso = (conta: string) => `progresso-${conta}`
