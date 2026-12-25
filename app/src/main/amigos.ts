import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  MODOS,
  PROTOCOLO_CAPA,
  type AmigosNaTela,
  type Modo,
  type Resultado,
  type Verificacao
} from '../compartilhado/api'
import type { Resposta } from './conta'

/** Intervalo entre os avisos ao servidor. Ele dá alguém por offline depois de 7 minutos sem aviso. */
const INTERVALO_EM_USO_MS = 60_000
const INTERVALO_EM_SEGUNDO_PLANO_MS = 180_000

export interface JogoAberto {
  nome: string
  /** Número do jogo na Steam, quando é de lá. */
  appId: string | null
  /** Só nos amigos: o jogo está aberto no celular. */
  noCelular?: boolean
}

/** A capa do jogo aberto por alguém, que a interface pede ao Kymera. */
export const capaDoAmigo = (appId: string) => `${PROTOCOLO_CAPA}://jogo-de-amigo/${appId}`

interface Pessoa {
  id: string
  nome: string
  avatar: string | null
  /** Falta nos servidores mais antigos. */
  verificacao?: Verificacao | null
}

interface Lista {
  codigo: string
  /** A descrição falta nos servidores mais antigos. */
  amigos: (Pessoa & { descricao?: string; estado: 'online' | 'ausente' | 'offline'; jogo: JogoAberto | null })[]
  recebidos: Pessoa[]
  enviados: Pessoa[]
}

interface Opcoes {
  /** Onde fica a escolha de quem está na conta agora. */
  arquivo(): string
  pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  jogoAberto(): JogoAberto | null
  /** A pessoa saiu de perto do computador. */
  longe(): boolean
  emUso(): boolean
  aoMudar(): void
}

const VAZIA: Lista = { codigo: '', amigos: [], recebidos: [], enviados: [] }

/** Amigos da conta. Enquanto ela está ligada, avisa o servidor e recebe a situação de cada um. */
export class Amigos {
  private modo: Modo
  private lista: Lista | null = null
  private falhou = false
  private ligado = false
  private espera: NodeJS.Timeout | undefined
  private avisando = false
  private avisarDeNovo = false
  private ultimoAviso = 0
  private ultimoJogo: string | undefined

  constructor(private readonly opcoes: Opcoes) {
    this.modo = this.lerModo()
  }

  naTela(): AmigosNaTela {
    const { codigo, amigos, recebidos, enviados } = this.lista ?? VAZIA
    const pessoa = ({ id, nome, avatar, verificacao }: Pessoa) => ({
      id,
      nome,
      verificacao: verificacao ?? null,
      // A interface não acessa a internet nem conhece o endereço da foto.
      avatar: avatar && `${PROTOCOLO_CAPA}://amigo/${id}/${encodeURIComponent(avatar.split('/').pop()!)}`
    })
    return {
      situacao: this.falhou ? 'sem-conexao' : this.lista ? 'pronta' : 'carregando',
      modo: this.modo,
      codigo,
      amigos: amigos.map((a) => ({
        ...pessoa(a),
        descricao: a.descricao ?? '',
        // Sem conexão, não dá para saber quem está online.
        estado: this.falhou ? 'offline' : a.estado,
        jogo:
          a.jogo && !this.falhou
            ? {
                nome: a.jogo.nome,
                capa: a.jogo.appId && capaDoAmigo(a.jogo.appId),
                ...(a.jogo.noCelular && { noCelular: true })
              }
            : null
      })),
      recebidos: recebidos.map(pessoa),
      enviados: enviados.map(pessoa)
    }
  }

  /** Endereço da foto de alguém da lista. */
  avatar(id: string): string | null {
    const { amigos, recebidos, enviados } = this.lista ?? VAZIA
    return [...amigos, ...recebidos, ...enviados].find((p) => p.id === id)?.avatar ?? null
  }

  algumJoga(appId: string): boolean {
    return this.lista?.amigos.some((a) => a.jogo?.appId === appId) ?? false
  }

  /** Começa quando a conta entra e para quando ela sai. */
  ligar(ligado: boolean): void {
    if (ligado === this.ligado) return
    this.ligado = ligado
    clearTimeout(this.espera)
    this.lista = null
    this.falhou = false
    this.ultimoJogo = undefined
    if (ligado) {
      // A escolha é de cada conta.
      this.modo = this.lerModo()
      void this.avisar()
    }
    this.opcoes.aoMudar()
  }

  /** A pessoa voltou para o Kymera depois de um tempo. */
  voltou(): void {
    if (Date.now() - this.ultimoAviso >= INTERVALO_EM_USO_MS) void this.avisar()
  }

  /** Busca a lista agora, depois de algo que a muda por fora. */
  buscarDeNovo(): void {
    void this.avisar()
  }

  /** Avisa na hora se o jogo aberto for outro. */
  jogoMudou(): void {
    if (this.ligado && JSON.stringify(this.opcoes.jogoAberto()) !== this.ultimoJogo) void this.avisar()
  }

  /** Some da lista dos amigos sem esperar o prazo, antes de fechar ou sair da conta. */
  async despedir(): Promise<void> {
    if (!this.ligado) return
    const pedido = this.opcoes.pedir('POST', '/presenca', { estado: 'invisivel', jogo: null })
    this.ligar(false)
    await pedido
  }

  async mudarModo(modo: unknown): Promise<Resultado> {
    if (!MODOS.includes(modo as Modo)) return { ok: false, erro: 'Opção inválida.' }
    try {
      const arquivo = this.opcoes.arquivo()
      mkdirSync(dirname(arquivo), { recursive: true })
      writeFileSync(arquivo, JSON.stringify({ versao: 1, modo }))
    } catch (erro) {
      console.error('Não foi possível salvar o modo:', erro)
      return { ok: false, erro: 'Não foi possível salvar a sua escolha.' }
    }
    this.modo = modo as Modo
    this.opcoes.aoMudar()
    await this.avisar()
    return { ok: true }
  }

  adicionar(codigo: string): Promise<Resultado> {
    return this.mudar('POST', '/amigos', { codigo })
  }

  aceitar(id: string): Promise<Resultado> {
    return this.mudar('PUT', `/amigos/${encodeURIComponent(id)}`)
  }

  desfazer(id: string): Promise<Resultado> {
    return this.mudar('DELETE', `/amigos/${encodeURIComponent(id)}`)
  }

  trocarCodigo(): Promise<Resultado> {
    return this.mudar('POST', '/codigo')
  }

  /** Apaga o que o servidor guarda. Quem chama precisa sair da conta, ou o próximo aviso recria tudo. */
  async apagar(): Promise<Resultado> {
    const pedido = this.opcoes.pedir('DELETE', '')
    this.ligar(false)
    const resposta = await pedido
    if (resposta.ok) return { ok: true }
    this.ligar(true)
    return resposta
  }

  private async mudar(metodo: string, caminho: string, corpo?: unknown): Promise<Resultado> {
    const resposta = await this.opcoes.pedir(metodo, caminho, corpo)
    // Mesmo com uma recusa, a lista pode estar velha.
    await this.avisar()
    return resposta.ok ? { ok: true } : resposta
  }

  private async avisar(): Promise<void> {
    if (!this.ligado) return
    if (this.avisando) {
      this.avisarDeNovo = true
      return
    }
    this.avisando = true
    clearTimeout(this.espera)
    try {
      do {
        this.avisarDeNovo = false
        await this.avisarUmaVez()
      } while (this.avisarDeNovo && this.ligado)
    } finally {
      this.avisando = false
    }
    if (!this.ligado) return
    clearTimeout(this.espera)
    this.espera = setTimeout(
      () => void this.avisar(),
      this.opcoes.emUso() ? INTERVALO_EM_USO_MS : INTERVALO_EM_SEGUNDO_PLANO_MS
    )
  }

  private async avisarUmaVez(): Promise<void> {
    const jogo = this.opcoes.jogoAberto()
    this.ultimoJogo = JSON.stringify(jogo)
    this.ultimoAviso = Date.now()
    const estado =
      this.modo === 'invisivel' ? 'invisivel' : !jogo && this.opcoes.longe() ? 'ausente' : 'online'
    const resposta = await this.opcoes.pedir<Lista>('POST', '/presenca', {
      estado,
      jogo: this.modo === 'visivel' ? jogo : null
    })
    // A pessoa pode ter saído enquanto o servidor respondia.
    if (!this.ligado) return
    this.falhou = !resposta.ok
    if (resposta.ok) this.lista = resposta.dados
    this.opcoes.aoMudar()
  }

  private lerModo(): Modo {
    try {
      const { modo } = JSON.parse(readFileSync(this.opcoes.arquivo(), 'utf8'))
      if (MODOS.includes(modo)) return modo
      throw new Error('formato inesperado')
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code === 'ENOENT') return 'visivel'
      console.error('Não foi possível ler o modo:', erro)
      // Na dúvida, ninguém aparece sem querer.
      return 'invisivel'
    }
  }
}
