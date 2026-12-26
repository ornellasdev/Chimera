import type {
  ApiDasPartidas,
  JogoDaPartida,
  NovaPartida,
  PartidaNaTela,
  PartilhaNaTela,
  PessoaNaTela,
  QuemVeOsJogos,
  Resultado,
  ResultadoCom
} from '../compartilhado/api'
import { chaveDoJogo } from '../compartilhado/partida'
import type { Resposta } from './conta'
import type { Aviso } from './conversas'

export const LEMBRETE_MS = 10 * 60_000
/** As listas das lojas chegam aos poucos quando o Kymera abre. */
const ESPERA_DOS_JOGOS_MS = 15_000
/** Quem participa de uma partida de um servidor recebe o mesmo aviso por dois canais. */
const ESPERA_DO_AVISO_MS = 150
/** O maior prazo que um `setTimeout` aceita passa de 24 dias. */
const PRAZO_MAXIMO_MS = 20 * 24 * 60 * 60_000
/** O máximo que o servidor aceita. */
const JOGOS_MAXIMO = 3000

export interface JogoCompartilhado {
  nome: string
  /** Número do jogo na Steam, quando é de lá. */
  appId: string | null
}

type Partida = Omit<PartidaNaTela, 'jogo'> & { jogo: JogoCompartilhado }

interface Opcoes {
  pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  aoMudar(partidas: PartidaNaTela[]): void
  aoMudarPartida(codigo: string): void
  /** Os jogos que a pessoa vê na biblioteca deste aparelho. */
  jogos(): JogoCompartilhado[]
  /** Este aparelho só conhece os jogos da Steam, e não mexe nos outros da lista. */
  soSteam?: boolean
  imagens(appId: string): Pick<JogoDaPartida, 'capa' | 'arte'> | Promise<Pick<JogoDaPartida, 'capa' | 'arte'>>
  /** Troca o endereço da foto por um que a interface consiga abrir. */
  foto?(pessoa: string, avatar: string): string
  /** Faltam 10 minutos. Sem isto, quem marca os lembretes é o Android. */
  aoLembrar?(partida: PartidaNaTela): void
}

const caminho = (codigo: string) => `/partidas/${encodeURIComponent(codigo)}`
const SEM_IMAGENS = { capa: null, arte: null }

/** Partidas da pessoa e os jogos que ela escolheu compartilhar, no computador e no celular. */
export class Partidas implements ApiDasPartidas {
  private lista: PartidaNaTela[] = []
  private ligado = false
  /** Muda ao ligar e desligar, para respostas atrasadas não valerem. */
  private vez = 0
  private buscando: Promise<void> | null = null
  private buscarDeNovo = false
  /** Alguma partida mudou depois da última busca. */
  private velha = false
  /** Falso até a primeira lista chegar. Só nela um lembrete atrasado ainda vale. */
  private chegou = false
  private readonly lembretes = new Map<string, { quando: string; prazo: ReturnType<typeof setTimeout> }>()
  private readonly mudaram = new Map<string, ReturnType<typeof setTimeout>>()
  /** Com quem a pessoa compartilha. Sem valor até o servidor dizer. */
  private com: QuemVeOsJogos | null | undefined
  private esperaDosJogos: ReturnType<typeof setTimeout> | undefined
  /** A última lista de jogos que o servidor recebeu deste aparelho. */
  private enviada = ''

  constructor(private readonly opcoes: Opcoes) {}

  /** Liga quando a pessoa entra na conta e desliga quando ela sai. */
  ligar(ligado: boolean): void {
    if (ligado === this.ligado && (ligado || (this.lista.length === 0 && this.com === undefined))) return
    this.pausar()
    this.ligado = ligado
    if (ligado) {
      this.jogosMudaram()
      return void this.buscar()
    }
    this.com = undefined
    this.enviada = ''
    this.chegou = false
    this.lista = []
    this.opcoes.aoMudar([])
    this.marcarLembretes()
  }

  /** Para de buscar sem esquecer a lista, com o celular em segundo plano. */
  pausar(): void {
    this.ligado = false
    this.vez++
    clearTimeout(this.esperaDosJogos)
  }

  /** O canal de avisos abriu, e algo pode ter mudado enquanto ele estava fechado. */
  conectou(): void {
    void this.buscar()
  }

  ouvir({ tipo, partida, minha }: Aviso): void {
    if (tipo !== 'partida' || typeof partida !== 'string') return
    this.velha = true
    this.avisarMudanca(partida)
    // As dos servidores que não são da pessoa esperam ela abrir a lista.
    if (minha) void this.buscar()
  }

  /** A biblioteca mudou, e a lista compartilhada muda com ela. */
  jogosMudaram(): void {
    if (!this.ligado || this.com === null) return
    clearTimeout(this.esperaDosJogos)
    this.esperaDosJogos = setTimeout(() => void this.sincronizar(), ESPERA_DOS_JOGOS_MS)
  }

  async listar(): Promise<PartidaNaTela[]> {
    if (this.velha) await this.buscar()
    return this.lista
  }

  async ver(codigo: string) {
    return this.comPartida(await this.opcoes.pedir<{ partida: Partida }>('GET', caminho(codigo)))
  }

  async criar(partida: NovaPartida): Promise<ResultadoCom<{ codigo: string }>> {
    const resposta = await this.opcoes.pedir<{ codigo: string }>('POST', '/partidas', partida)
    if (!resposta.ok) return resposta
    await this.buscar()
    return { ok: true, codigo: resposta.dados.codigo }
  }

  async responder(codigo: string, vai: boolean) {
    const resposta = await this.opcoes.pedir<{ partida: Partida }>('PUT', caminho(codigo), { vai })
    // Mesmo com uma recusa, a partida pode ter mudado.
    this.avisarMudanca(codigo)
    await this.buscar()
    return this.comPartida(resposta)
  }

  async cancelar(codigo: string): Promise<Resultado> {
    const resposta = await this.opcoes.pedir('DELETE', caminho(codigo))
    this.avisarMudanca(codigo)
    await this.buscar()
    return resposta.ok ? { ok: true } : resposta
  }

  async verPartilha(): Promise<ResultadoCom<{ partilha: PartilhaNaTela }>> {
    const resposta = await this.buscarPartilha()
    if (!resposta.ok) return resposta
    const { com, ocultos } = resposta.dados
    const chaves = new Set(ocultos.map(chaveDoJogo))
    const nomes = new Map(this.opcoes.jogos().map(({ nome }) => [chaveDoJogo(nome), nome]))
    return {
      ok: true,
      partilha: {
        com,
        jogos: [...nomes]
          .map(([chave, nome]) => ({ nome, oculto: chaves.has(chave) }))
          .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }))
      }
    }
  }

  async compartilhar(com: QuemVeOsJogos | null, ocultos: string[]): Promise<Resultado> {
    clearTimeout(this.esperaDosJogos)
    const chaves = new Set(ocultos.map(chaveDoJogo))
    const jogos = com ? this.jogosDaqui().map((j) => ({ ...j, oculto: chaves.has(chaveDoJogo(j.nome)) })) : []
    const resposta = await this.opcoes.pedir('PUT', '/partilha', { com, jogos, soSteam: this.opcoes.soSteam === true })
    if (!resposta.ok) return resposta
    this.com = com
    this.enviada = ''
    return { ok: true }
  }

  async emComum(pessoas: string[]) {
    const resposta = await this.opcoes.pedir<{ faltam: string[]; jogos: JogoCompartilhado[] }>('POST', '/comuns', { pessoas })
    if (!resposta.ok) return resposta
    const { faltam, jogos } = resposta.dados
    return { ok: true as const, faltam, jogos: await Promise.all(jogos.map((j) => this.comImagens(j))) }
  }

  private async buscarPartilha() {
    const resposta = await this.opcoes.pedir<{ com: QuemVeOsJogos | null; ocultos: string[] }>('GET', '/partilha')
    if (resposta.ok) this.com = resposta.dados.com
    return resposta
  }

  private jogosDaqui(): JogoCompartilhado[] {
    return this.opcoes.jogos().slice(0, JOGOS_MAXIMO)
  }

  /** Manda a lista de jogos só de quem compartilha, e só quando ela muda. */
  private async sincronizar(): Promise<void> {
    const { vez } = this
    if (this.com === undefined) await this.buscarPartilha()
    if (vez !== this.vez || !this.com) return
    const jogos = this.jogosDaqui()
    const agora = JSON.stringify(jogos)
    // Uma lista vazia quer dizer que as lojas ainda não responderam.
    if (jogos.length === 0 || agora === this.enviada) return
    const resposta = await this.opcoes.pedir<{ ligada: boolean }>('PUT', '/partilha/jogos', {
      jogos,
      soSteam: this.opcoes.soSteam === true
    })
    if (vez !== this.vez || !resposta.ok) return
    this.enviada = agora
    // A pessoa parou de compartilhar em outro aparelho.
    if (!resposta.dados.ligada) this.com = null
  }

  private async comImagens({ nome, appId }: JogoCompartilhado): Promise<JogoDaPartida> {
    return { nome, appId, ...(appId ? await this.opcoes.imagens(appId) : SEM_IMAGENS) }
  }

  private async comTudo(partida: Partida): Promise<PartidaNaTela> {
    const { foto } = this.opcoes
    const comFoto = (p: PessoaNaTela) => (foto && p.avatar ? { ...p, avatar: foto(p.id, p.avatar) } : p)
    return { ...partida, jogo: await this.comImagens(partida.jogo), pessoas: partida.pessoas.map(comFoto) }
  }

  private async comPartida(resposta: Resposta<{ partida: Partida }>): Promise<ResultadoCom<{ partida: PartidaNaTela }>> {
    return resposta.ok ? { ok: true, partida: await this.comTudo(resposta.dados.partida) } : resposta
  }

  private avisarMudanca(codigo: string): void {
    clearTimeout(this.mudaram.get(codigo))
    const avisar = () => {
      this.mudaram.delete(codigo)
      this.opcoes.aoMudarPartida(codigo)
    }
    this.mudaram.set(codigo, setTimeout(avisar, ESPERA_DO_AVISO_MS))
  }

  /** Termina quando a lista estiver tão nova quanto o pedido. */
  private buscar(): Promise<void> {
    if (!this.ligado) return Promise.resolve()
    if (this.buscando) this.buscarDeNovo = true
    this.buscando ??= this.buscarAteAcabar().finally(() => (this.buscando = null))
    return this.buscando
  }

  private async buscarAteAcabar(): Promise<void> {
    do {
      this.buscarDeNovo = false
      this.velha = false
      const { vez } = this
      const resposta = await this.opcoes.pedir<{ partidas: Partida[] }>('GET', '/partidas')
      const partidas = resposta.ok ? await Promise.all(resposta.dados.partidas.map((p) => this.comTudo(p))) : null
      if (vez !== this.vez) {
        // Quem saiu e entrou de novo precisa da própria lista.
        this.buscarDeNovo = this.ligado
      } else if (partidas) {
        this.lista = partidas
        this.opcoes.aoMudar(partidas)
        this.marcarLembretes()
        this.chegou = true
      }
    } while (this.buscarDeNovo && this.ligado)
  }

  private marcarLembretes(): void {
    if (!this.opcoes.aoLembrar) return
    const valendo = this.lista.filter((p) => p.lembrar && p.vai)
    for (const [codigo, { prazo, quando }] of this.lembretes) {
      if (valendo.some((p) => p.codigo === codigo && p.quando === quando)) continue
      clearTimeout(prazo)
      this.lembretes.delete(codigo)
    }
    for (const { codigo, quando } of valendo) {
      const falta = Date.parse(quando) - Date.now()
      if (falta <= 0 || falta > PRAZO_MAXIMO_MS || this.lembretes.has(codigo)) continue
      // Quem marca uma partida para daqui a 5 minutos não precisa do lembrete. Quem abre o Kymera nessa hora, sim.
      if (falta < LEMBRETE_MS && this.chegou) continue
      const prazo = setTimeout(() => void this.lembrar(codigo), Math.max(0, falta - LEMBRETE_MS))
      this.lembretes.set(codigo, { quando, prazo })
    }
  }

  private async lembrar(codigo: string): Promise<void> {
    const { vez } = this
    const resposta = await this.opcoes.pedir<{ partida: Partida }>('GET', caminho(codigo))
    // Sem internet, vale o que já se sabe. Se o servidor respondeu, a partida foi cancelada.
    const guardada = () => (!resposta.ok && resposta.status && resposta.status < 500 ? undefined : this.lista.find((p) => p.codigo === codigo))
    const partida = resposta.ok ? await this.comTudo(resposta.dados.partida) : guardada()
    if (vez === this.vez && partida?.vai) this.opcoes.aoLembrar?.(partida)
  }
}
