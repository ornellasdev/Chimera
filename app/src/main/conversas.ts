import type {
  ConversaNaTela,
  MensagemNaTela,
  MensagemNova,
  Resultado,
  ResultadoEnvio,
  ResultadoMensagens
} from '../compartilhado/api'
import type { RecursosDoServidor } from './anexos'
import type { Resposta } from './conta'

/** O servidor de avisos derruba quem fica um minuto sem dar sinal. */
const SINAL_MS = 25_000
const ESPERA_INICIAL_MS = 2_000
const ESPERA_MAXIMA_MS = 60_000
/** Sem os avisos, a lista é buscada de tempos em tempos. */
const INTERVALO_SEM_AVISOS_MS = 60_000

interface Canal {
  endereco: string
  chave: string
  nome: string
}

/** Dados públicos do Firebase, que acorda o celular quando chega uma mensagem. */
export interface Firebase {
  projeto: string
  remetente: string
  app: string
  chave: string
}

interface Opcoes {
  pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  aoMudar(conversas: ConversaNaTela[]): void
  /** Chegou uma mensagem de um amigo enquanto o aplicativo estava ligado. */
  aoReceber?(conversa: ConversaNaTela): void
  /** Só no celular: o servidor sabe avisar com o aplicativo fechado. */
  aoTerFirebase?(firebase: Firebase): void
  /** O que este servidor deixa enviar além do texto. */
  aoSaberAnexos?(recursos: RecursosDoServidor): void
  abrirSoquete?(endereco: string): WebSocket
  /** Avisos que não são de conversas com amigos. */
  aoOuvir?(aviso: Aviso): void
  /** O canal abriu. O que mudou antes disso não teve aviso. */
  aoConectar?(): void
}

/** O que o servidor conta pelo canal, sem o texto de nenhuma mensagem. */
export interface Aviso {
  tipo?: string
  [campo: string]: unknown
}

const PREFIXO = 'realtime:'
const lugar = (amigo: string) => `/conversas/${encodeURIComponent(amigo)}`

/**
 * Conversas com amigos, no computador e no celular. Um canal do Supabase Realtime diz que há algo
 * novo, e o conteúdo vem do servidor do Kymera.
 */
export class Conversas {
  private lista: ConversaNaTela[] | null = null
  private ligado = false
  /** Muda ao ligar e desligar, para respostas atrasadas não valerem. */
  private vez = 0
  private canal: Canal | null = null
  private soquete: WebSocket | null = null
  private sinal: ReturnType<typeof setInterval> | undefined
  private espera: ReturnType<typeof setTimeout> | undefined
  private busca: ReturnType<typeof setTimeout> | undefined
  private falhas = 0
  private buscando = false
  private buscarDeNovo = false

  /** Outros canais ouvidos na mesma ligação: os dos servidores da pessoa. */
  private seguidos = new Set<string>()
  private dizer: ((topico: string, evento: string, dados: unknown) => void) | null = null

  constructor(private readonly opcoes: Opcoes) {}

  naTela(): ConversaNaTela[] {
    return this.lista ?? []
  }

  /** Liga quando a pessoa entra na conta e desliga quando ela sai. */
  ligar(ligado: boolean): void {
    if (ligado === this.ligado && (ligado || !this.lista)) return
    this.ligado = ligado
    this.desconectar()
    if (ligado) {
      void this.conectar()
      return
    }
    this.lista = null
    this.canal = null
    this.opcoes.aoMudar([])
  }

  /** Para de ouvir sem esquecer a lista, com o celular em segundo plano. */
  pausar(): void {
    this.ligado = false
    this.desconectar()
  }

  /** Passa a ouvir estes canais, além do da pessoa, e larga os que não estão na lista. */
  seguir(canais: string[]): void {
    const novos = new Set(canais)
    if (this.sinal !== undefined) {
      for (const canal of this.seguidos) if (!novos.has(canal)) this.dizer?.(PREFIXO + canal, 'phx_leave', {})
      for (const canal of novos) if (!this.seguidos.has(canal)) this.entrarEm(canal)
    }
    this.seguidos = novos
  }

  private entrarEm(canal: string): void {
    this.dizer?.(PREFIXO + canal, 'phx_join', { config: { broadcast: { self: false }, private: false } })
  }

  /** Mensagens em ordem. Sem `antes`, as mais novas. */
  async ler(amigo: string, antes?: number): Promise<ResultadoMensagens> {
    const resposta = await this.opcoes.pedir<{ mensagens: MensagemNaTela[] }>(
      'GET',
      lugar(amigo) + (antes ? `?antes=${antes}` : '')
    )
    return resposta.ok ? { ok: true, mensagens: resposta.dados.mensagens } : resposta
  }

  async enviar(amigo: string, mensagem: MensagemNova, chave: string): Promise<ResultadoEnvio> {
    const resposta = await this.mudar<{ id: number }>('POST', lugar(amigo), { ...mensagem, chave })
    return resposta.ok ? { ok: true, id: resposta.dados.id } : resposta
  }

  async marcarLida(amigo: string, ate: number): Promise<Resultado> {
    const resposta = await this.mudar('PUT', `${lugar(amigo)}/lida`, { ate })
    return resposta.ok ? { ok: true } : resposta
  }

  async apagar(id: number): Promise<Resultado> {
    const resposta = await this.mudar('DELETE', `/mensagens/${id}`)
    return resposta.ok ? { ok: true } : resposta
  }

  async reagir(id: number, emoji: string, por: boolean): Promise<Resultado> {
    const resposta = await this.mudar('PUT', `/mensagens/${id}/reacao`, { emoji, por })
    return resposta.ok ? { ok: true } : resposta
  }

  private async mudar<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>> {
    const resposta = await this.opcoes.pedir<T>(metodo, caminho, corpo)
    // Com o canal aberto, o próprio servidor avisa.
    if (resposta.ok && !this.conectado) void this.buscar()
    return resposta
  }

  private get conectado(): boolean {
    return this.soquete !== null && this.sinal !== undefined
  }

  private desconectar(): void {
    this.vez++
    clearTimeout(this.espera)
    clearTimeout(this.busca)
    this.falhas = 0
    this.fechar()
  }

  private fechar(): void {
    clearInterval(this.sinal)
    this.sinal = undefined
    this.dizer = null
    const { soquete } = this
    this.soquete = null
    soquete?.close()
  }

  private async conectar(): Promise<void> {
    const { vez } = this
    void this.buscar()
    if (!this.canal) {
      const resposta = await this.opcoes.pedir<{ canal: Canal | null; firebase?: Firebase | null } & RecursosDoServidor>('GET', '/canal')
      if (vez !== this.vez) return
      if (!resposta.ok) return this.tentarDeNovo()
      this.opcoes.aoSaberAnexos?.(resposta.dados)
      if (resposta.dados.firebase) this.opcoes.aoTerFirebase?.(resposta.dados.firebase)
      // Este servidor não avisa. A busca de tempos em tempos continua.
      if (!resposta.dados.canal) return
      this.canal = resposta.dados.canal
    }
    this.ouvir(this.canal)
  }

  private ouvir({ endereco, chave, nome }: Canal): void {
    const url = `${endereco}?apikey=${encodeURIComponent(chave)}&vsn=1.0.0`
    const soquete = this.opcoes.abrirSoquete?.(url) ?? new WebSocket(url)
    this.soquete = soquete
    const topico = PREFIXO + nome
    let ref = 0
    /** Cada entrada em um canal tem um número, que as mensagens seguintes repetem. */
    const entradas = new Map<string, string>()
    const dizer = (topic: string, event: string, payload: unknown) => {
      ref++
      if (event === 'phx_join') entradas.set(topic, String(ref))
      soquete.send(JSON.stringify({ topic, event, payload, ref: String(ref), join_ref: entradas.get(topic) ?? null }))
    }

    soquete.onopen = () => {
      if (soquete !== this.soquete) return
      this.dizer = dizer
      this.entrarEm(nome)
    }
    soquete.onmessage = ({ data }) => {
      if (soquete !== this.soquete) return
      let mensagem: any
      try {
        mensagem = JSON.parse(String(data))
      } catch {
        return
      }
      const { topic, event, payload } = mensagem ?? {}
      if (event === 'broadcast' && (topic === topico || this.seguidos.has(topic.slice(PREFIXO.length)))) {
        const aviso: Aviso = payload?.payload ?? {}
        if (topic === topico && (aviso.tipo ?? 'conversas') === 'conversas') return void this.buscar()
        return this.opcoes.aoOuvir?.(aviso)
      }
      if (topic !== topico) return
      if (event === 'phx_error' || event === 'phx_close' || payload?.status === 'error') return soquete.close()
      if (event !== 'phx_reply' || this.sinal !== undefined) return
      this.falhas = 0
      for (const canal of this.seguidos) this.entrarEm(canal)
      this.sinal = setInterval(() => dizer('phoenix', 'heartbeat', {}), SINAL_MS)
      // O que chegou antes de o canal abrir não teve aviso.
      void this.buscar()
      this.opcoes.aoConectar?.()
    }
    soquete.onclose = () => {
      if (soquete !== this.soquete) return
      this.fechar()
      // O endereço ou a chave podem ter mudado.
      this.canal = null
      this.tentarDeNovo()
    }
  }

  private tentarDeNovo(): void {
    clearTimeout(this.espera)
    const espera = Math.min(ESPERA_INICIAL_MS * 2 ** this.falhas++, ESPERA_MAXIMA_MS)
    this.espera = setTimeout(() => void this.conectar(), espera)
  }

  /** Pega a lista de novo. O servidor também avisa pelo canal, quando ele está aberto. */
  async buscar(): Promise<void> {
    if (!this.ligado) return
    if (this.buscando) {
      this.buscarDeNovo = true
      return
    }
    this.buscando = true
    try {
      do {
        this.buscarDeNovo = false
        await this.buscarUmaVez()
      } while (this.buscarDeNovo && this.ligado)
    } finally {
      this.buscando = false
    }
    clearTimeout(this.busca)
    if (this.ligado && !this.conectado) {
      this.busca = setTimeout(() => void this.buscar(), INTERVALO_SEM_AVISOS_MS)
    }
  }

  private async buscarUmaVez(): Promise<void> {
    const { vez } = this
    const resposta = await this.opcoes.pedir<{ conversas: ConversaNaTela[] }>('GET', '/conversas')
    // Quem saiu e entrou de novo precisa da própria lista.
    if (vez !== this.vez) return void (this.buscarDeNovo = true)
    if (!resposta.ok) return
    const antes = this.lista
    this.lista = resposta.dados.conversas
    this.opcoes.aoMudar(this.lista)
    // Na primeira busca, tudo já estava lá antes de o aplicativo abrir.
    if (!antes) return
    for (const conversa of this.lista) {
      const conhecida = antes.find((c) => c.amigo === conversa.amigo)?.ultima.id ?? 0
      if (conversa.novas > 0 && !conversa.ultima.minha && conversa.ultima.id > conhecida) {
        this.opcoes.aoReceber?.(conversa)
      }
    }
  }
}
