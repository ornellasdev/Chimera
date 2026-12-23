import type {
  Aparelhagem,
  ApiDaVoz,
  AvisoDaVoz,
  EstadoDaVoz,
  FaixaDePessoa,
  PessoaNaVoz,
  Resultado,
  ResultadoDaVoz,
  Sala
} from '../compartilhado/api'
import type { Resposta } from './conta'
import type { Aviso } from './conversas'

/** Como o servidor conta quem está em uma sala. */
export type PessoaNoServidor = Omit<PessoaNaVoz, 'eu'>
interface SalaNoServidor {
  pessoas: PessoaNoServidor[]
  quando: number
}
export interface VozNoServidor {
  eu: string
  /** Ausente nos servidores sem chamadas. */
  voz?: boolean
  chamadas?: (SalaNoServidor & { amigo: string })[]
}

interface Opcoes {
  pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  aoMudar(estado: EstadoDaVoz): void
  aoAvisar(aviso: AvisoDaVoz): void
  foto?(pessoa: string, avatar: string): string
}

/** Leva os pedidos das chamadas ao servidor e conta à interface quem está nelas. */
export class Voz implements ApiDaVoz {
  private eu = ''
  private disponivel = false
  /** Pelo amigo da chamada. */
  private chamadas = new Map<string, SalaNoServidor>()
  private bilhete: string | null = null

  constructor(private readonly opcoes: Opcoes) {}

  async ver(): Promise<EstadoDaVoz> {
    return this.naTela()
  }

  /** A lista dos servidores chegou, e com ela as chamadas. Nula quando a pessoa sai da conta. */
  receber(dados: VozNoServidor | null): void {
    this.eu = dados?.eu ?? ''
    this.disponivel = dados?.voz === true
    this.chamadas = new Map((dados?.chamadas ?? []).map((c) => [c.amigo, c]))
    this.publicar()
  }

  ouvirAviso({ tipo, canal, amigo, pessoas, quando }: Aviso): void {
    if ((tipo === 'recusada' || tipo === 'recusei') && typeof amigo === 'string') {
      return this.opcoes.aoAvisar({ tipo, amigo })
    }
    if (tipo !== 'voz' || !Array.isArray(pessoas) || typeof quando !== 'number') return
    const sala = { pessoas: pessoas as PessoaNoServidor[], quando }
    if (typeof amigo === 'string') {
      if (quando < (this.chamadas.get(amigo)?.quando ?? 0)) return
      // Vazia, ela fica para um aviso atrasado não ressuscitar a chamada.
      this.chamadas.set(amigo, sala)
      this.publicar()
      this.opcoes.aoAvisar({ tipo: 'sala', sala: { amigo }, ...this.agora(sala) })
    } else if (typeof canal === 'number') {
      this.opcoes.aoAvisar({ tipo: 'sala', sala: { canal }, ...this.agora(sala) })
    }
  }

  async entrar(sala: Sala, conexao: { oferta: string; mid: string } & Aparelhagem) {
    const resposta = await this.opcoes.pedir<{ bilhete: string; resposta: string } & SalaNoServidor>('POST', '/voz/entrar', {
      ...sala,
      ...conexao
    })
    if (resposta.ok) this.bilhete = resposta.dados.bilhete
    return this.comSala(resposta)
  }

  async manter(bilhete: string, aparelhagem: Aparelhagem) {
    return this.comSala(await this.opcoes.pedir<SalaNoServidor>('PUT', '/voz', { bilhete, ...aparelhagem }))
  }

  async sair(bilhete: string): Promise<void> {
    if (this.bilhete === bilhete) this.bilhete = null
    await this.opcoes.pedir('DELETE', '/voz', { bilhete })
  }

  /** O aplicativo está fechando. Sem isto, os outros veriam a pessoa por mais dois minutos. */
  async despedir(): Promise<void> {
    if (this.bilhete) await this.sair(this.bilhete)
  }

  async recusar(amigo: string): Promise<Resultado> {
    const resposta = await this.opcoes.pedir('POST', '/voz/recusar', { amigo })
    return resposta.ok ? { ok: true } : resposta
  }

  ouvir(bilhete: string, faixas: FaixaDePessoa[]) {
    return this.pedir<{ oferta: string | null; faixas: (FaixaDePessoa & { mid: string })[] }>('POST', '/voz/ouvir', { bilhete, faixas })
  }

  responder(bilhete: string, sdp: string) {
    return this.pedir<object>('PUT', '/voz/resposta', { bilhete, sdp })
  }

  transmitir(bilhete: string, tela: { oferta: string; mid: string; midDoSom: string | null }) {
    return this.pedir<{ resposta: string }>('POST', '/voz/tela', { bilhete, ...tela })
  }

  fechar(bilhete: string, faixas: { oferta: string; mids: string[]; tela: boolean }) {
    return this.pedir<{ resposta: string | null }>('PUT', '/voz/fechar', { bilhete, ...faixas })
  }

  naSala(pessoas: PessoaNoServidor[]): PessoaNaVoz[] {
    const { foto } = this.opcoes
    return pessoas.map((p) => ({
      ...p,
      avatar: p.avatar && foto ? foto(p.id, p.avatar) : p.avatar,
      eu: p.id === this.eu
    }))
  }

  private agora({ pessoas, quando }: SalaNoServidor) {
    return { pessoas: this.naSala(pessoas), quando }
  }

  private async pedir<T extends object>(metodo: string, caminho: string, corpo: unknown): Promise<ResultadoDaVoz<T>> {
    const resposta = await this.opcoes.pedir<T>(metodo, caminho, corpo)
    return resposta.ok ? { ok: true, ...resposta.dados } : this.falhar(resposta)
  }

  private comSala<T extends SalaNoServidor>(resposta: Resposta<T>): ResultadoDaVoz<Omit<T, 'pessoas'> & { pessoas: PessoaNaVoz[] }> {
    if (!resposta.ok) return this.falhar(resposta)
    return { ok: true, ...resposta.dados, pessoas: this.naSala(resposta.dados.pessoas) }
  }

  /** Uma recusa do servidor acaba com a chamada. Uma falha dele ou da internet, não. */
  private falhar({ erro, status = 0 }: { erro: string; status?: number }): { ok: false; erro: string; acabou?: boolean } {
    return { ok: false, erro, ...(status >= 400 && status < 500 && { acabou: true }) }
  }

  private naTela(): EstadoDaVoz {
    return {
      disponivel: this.disponivel,
      chamadas: [...this.chamadas].flatMap(([amigo, { pessoas }]) =>
        pessoas.length > 0 ? [{ amigo, pessoas: this.naSala(pessoas) }] : []
      )
    }
  }

  private publicar(): void {
    this.opcoes.aoMudar(this.naTela())
  }
}
