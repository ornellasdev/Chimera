import type {
  ApiDosServidores,
  CanalNaTela,
  CaraDoServidor,
  ConviteNaTela,
  HorasDoLink,
  LinkDeConvite,
  MembroNaTela,
  MensagemNaTela,
  MensagemNova,
  Papel,
  PessoaNaVoz,
  Resultado,
  ResultadoCom,
  ResultadoEnvio,
  ResultadoMensagens,
  ServidorNaTela
} from '../compartilhado/api'
import type { JogoAberto } from './amigos'
import type { Resposta } from './conta'
import type { Aviso } from './conversas'
import type { PessoaNoServidor, VozNoServidor } from './voz'

/** Sem os avisos na hora, a lista é buscada de tempos em tempos. */
const INTERVALO_MS = 5 * 60_000
const NOVAS_MAXIMO = 100

type Canal = Omit<CanalNaTela, 'pessoas'> & {
  /** Nos canais de voz, com a hora em que o servidor leu a sala. */
  pessoas?: PessoaNoServidor[]
  quando?: number
}

/** `avisos` é o canal em que o servidor conta o que mudou. A interface não o recebe. */
type Servidor = Omit<ServidorNaTela, 'vez' | 'canais'> & {
  canais: Canal[]
  avisos: string
}

type Membro = Omit<MembroNaTela, 'eu' | 'jogo'> & { jogo?: JogoAberto | null }

interface Opcoes {
  pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  aoMudar(servidores: ServidorNaTela[]): void
  aoMudarCanal(canal: number): void
  /** Recebe o que a lista traz sobre as chamadas, ou `null` ao sair da conta. */
  voz?: { receber(dados: VozNoServidor | null): void; naSala(pessoas: PessoaNoServidor[]): PessoaNaVoz[] }
  /** Passa a ouvir os avisos destes canais. */
  seguir(canais: string[]): void
  /** Troca o endereço da foto por um que a interface consiga abrir. */
  foto?(pessoa: string, avatar: string): string
  /** Onde a interface acha a capa de um jogo da Steam. */
  capa(appId: string): string
}

const parte = (valor: string | number) => encodeURIComponent(valor)
const comDados = <T, R extends object>(resposta: Resposta<T>, ler: (dados: T) => R): ResultadoCom<R> =>
  resposta.ok ? { ok: true, ...ler(resposta.dados) } : resposta
const semDados = (resposta: Resposta<unknown>): Resultado => (resposta.ok ? { ok: true } : resposta)

/**
 * Servidores da pessoa, no computador e no celular. Uma mensagem nova só soma na contagem, e o
 * texto é buscado por quem está com o canal aberto. Isso poupa as chamadas do plano grátis.
 */
export class Servidores implements ApiDosServidores {
  private lista: Servidor[] = []
  private eu = ''
  /** Quem a pessoa bloqueou, para as mensagens delas não contarem. */
  private bloqueadas = new Set<string>()
  /** Quantas vezes algo além das mensagens mudou. */
  private mudancas = 0
  private ligado = false
  /** Muda ao ligar e desligar, para respostas atrasadas não valerem. */
  private vez = 0
  private buscando: Promise<void> | null = null
  private buscarDeNovo = false
  private espera: ReturnType<typeof setTimeout> | undefined
  /** Jogos da Steam que apareceram com os membros. */
  private readonly jogos = new Set<string>()
  /** Última mensagem avisada em cada canal. */
  private readonly ultimas = new Map<number, number>()

  constructor(private readonly opcoes: Opcoes) {}

  /** Liga quando a pessoa entra na conta e desliga quando ela sai. */
  ligar(ligado: boolean): void {
    if (ligado === this.ligado && (ligado || this.lista.length === 0)) return
    this.pausar()
    this.ligado = ligado
    if (ligado) return void this.buscar()
    this.lista = []
    this.ultimas.clear()
    this.opcoes.voz?.receber(null)
    this.publicar()
  }

  /** Para de buscar sem esquecer a lista, com o celular em segundo plano. */
  pausar(): void {
    this.ligado = false
    this.vez++
    clearTimeout(this.espera)
  }

  /** O canal de avisos abriu, e algo pode ter mudado enquanto ele estava fechado. */
  conectou(): void {
    this.mudancas++
    void this.buscar()
    // Quem está com um canal aberto também pode ter perdido mensagens.
    for (const { canais } of this.lista) for (const { id } of canais) this.opcoes.aoMudarCanal(id)
  }

  ouvir({ tipo, canal, id, de, ate, pessoas, quando }: Aviso): void {
    if (tipo === 'servidor' || tipo === 'servidores') {
      this.mudancas++
      return void this.buscar()
    }
    if (typeof canal !== 'number') return
    // A lista que está chegando pode ser de antes deste aviso.
    if (this.buscando) this.buscarDeNovo = true
    if (tipo === 'voz') {
      if (typeof quando !== 'number' || quando < (this.acharCanal(canal)?.quando ?? Infinity)) return
      return this.mudarCanal(canal, { pessoas: pessoas as PessoaNoServidor[], quando })
    }
    if (tipo === 'apagada') {
      this.opcoes.aoMudarCanal(canal)
      // A mensagem apagada podia ser uma das não lidas.
      if (this.acharCanal(canal)?.novas) void this.buscar()
      return
    }
    if (tipo === 'mudou') return this.opcoes.aoMudarCanal(canal)
    if (tipo === 'mensagem' && typeof id === 'number') {
      if (id <= (this.ultimas.get(canal) ?? 0)) return
      this.ultimas.set(canal, id)
      if (de !== this.eu && !this.bloqueadas.has(String(de))) this.contar(canal, (novas) => Math.min(novas + 1, NOVAS_MAXIMO))
      return this.opcoes.aoMudarCanal(canal)
    }
    if (tipo === 'lida' && typeof ate === 'number') {
      if (ate >= (this.ultimas.get(canal) ?? 0)) this.contar(canal, () => 0)
      else void this.buscar()
    }
  }

  async ver(): Promise<ServidorNaTela[]> {
    return this.naTela()
  }

  async criar(cara: CaraDoServidor) {
    return this.mudarLista(await this.opcoes.pedir<{ id: string }>('POST', '/servidores', cara))
  }

  async mudar(servidor: string, cara: CaraDoServidor) {
    return semDados(await this.eBuscar('PUT', `/servidores/${parte(servidor)}`, cara))
  }

  async apagar(servidor: string) {
    return semDados(await this.eBuscar('DELETE', `/servidores/${parte(servidor)}`))
  }

  async sair(servidor: string) {
    return semDados(await this.eBuscar('DELETE', `/servidores/${parte(servidor)}/membros/eu`))
  }

  async aceitarConvite(convite: string) {
    return this.mudarLista(await this.opcoes.pedir<{ id: string }>('POST', '/convites', { convite }))
  }

  async espiarConvite(convite: string) {
    return comDados(await this.opcoes.pedir<{ convite: ConviteNaTela }>('GET', `/convites/${parte(convite)}`), ({ convite }) => ({ convite }))
  }

  verConvite(servidor: string) {
    return this.convite('GET', servidor)
  }

  criarConvite(servidor: string) {
    return this.convite('POST', servidor)
  }

  async cancelarConvite(servidor: string) {
    return semDados(await this.opcoes.pedir('DELETE', `/servidores/${parte(servidor)}/convite`))
  }

  async criarLink(servidor: string, horas: HorasDoLink, para?: string) {
    const pedido = { horas, ...(para && { para }) }
    const resposta = await this.opcoes.pedir<{ codigo: string }>('POST', `/servidores/${parte(servidor)}/links`, pedido)
    return comDados(resposta, ({ codigo }) => ({ codigo }))
  }

  async cancelarLink(servidor: string, codigo: string) {
    return semDados(await this.opcoes.pedir('DELETE', `/servidores/${parte(servidor)}/links/${parte(codigo)}`))
  }

  async verMembros(servidor: string) {
    const resposta = await this.opcoes.pedir<{ membros: Membro[] }>('GET', `/servidores/${parte(servidor)}/membros`)
    return comDados(resposta, ({ membros }) => ({
      membros: membros.map(({ jogo, ...membro }) => {
        if (jogo?.appId) this.jogos.add(jogo.appId)
        return {
          ...this.comFoto(membro),
          eu: membro.id === this.eu,
          jogo: jogo
            ? { nome: jogo.nome, capa: jogo.appId && this.opcoes.capa(jogo.appId), ...(jogo.noCelular && { noCelular: true }) }
            : null
        }
      })
    }))
  }

  algumJoga(appId: string): boolean {
    return this.jogos.has(appId)
  }

  async mudarPapel(servidor: string, pessoa: string, papel: Papel) {
    return semDados(await this.eBuscar('PUT', `/servidores/${parte(servidor)}/membros/${parte(pessoa)}`, { papel }))
  }

  async removerMembro(servidor: string, pessoa: string) {
    return semDados(await this.eBuscar('DELETE', `/servidores/${parte(servidor)}/membros/${parte(pessoa)}`))
  }

  async criarCanal(servidor: string, tipo: CanalNaTela['tipo'], nome: string) {
    const caminho = `/servidores/${parte(servidor)}/canais`
    return this.mudarLista(await this.opcoes.pedir<{ id: number }>('POST', caminho, { tipo, nome }))
  }

  async renomearCanal(canal: number, nome: string) {
    return semDados(await this.eBuscar('PUT', `/canais/${parte(canal)}`, { nome }))
  }

  async apagarCanal(canal: number) {
    return semDados(await this.eBuscar('DELETE', `/canais/${parte(canal)}`))
  }

  lerCanal(canal: number, antes?: number): Promise<ResultadoMensagens> {
    return this.lerMensagens(canal, `mensagens${antes ? `?antes=${parte(antes)}` : ''}`)
  }

  verFixadas(canal: number) {
    return this.lerMensagens(canal, 'fixadas')
  }

  buscarNoCanal(canal: number, texto: string) {
    return this.lerMensagens(canal, `busca?texto=${parte(texto)}`)
  }

  private async lerMensagens(canal: number, quais: string): Promise<ResultadoMensagens> {
    const caminho = `/canais/${parte(canal)}/${quais}`
    return comDados(await this.opcoes.pedir<{ mensagens: MensagemNaTela[] }>('GET', caminho), ({ mensagens }) => ({
      mensagens: mensagens.map((m) => ({ ...m, ...(m.autor && { autor: this.comFoto(m.autor) }) }))
    }))
  }

  async enviarNoCanal(canal: number, mensagem: MensagemNova, chave: string): Promise<ResultadoEnvio> {
    const resposta = await this.opcoes.pedir<{ id: number }>('POST', `/canais/${parte(canal)}/mensagens`, { ...mensagem, chave })
    if (resposta.ok) this.contar(canal, () => 0)
    return comDados(resposta, ({ id }) => ({ id }))
  }

  async marcarCanalLido(canal: number, ate: number) {
    const resposta = await this.opcoes.pedir('PUT', `/canais/${parte(canal)}/lida`, { ate })
    if (resposta.ok) this.ouvir({ tipo: 'lida', canal, ate })
    return semDados(resposta)
  }

  async apagarDoCanal(canal: number, mensagem: number) {
    const resposta = await this.opcoes.pedir('DELETE', `/canais/${parte(canal)}/mensagens/${parte(mensagem)}`)
    if (resposta.ok) this.opcoes.aoMudarCanal(canal)
    return semDados(resposta)
  }

  async reagirNoCanal(canal: number, mensagem: number, emoji: string, por: boolean) {
    return this.mudarMensagem(canal, mensagem, 'reacao', { emoji, por })
  }

  async fixarNoCanal(canal: number, mensagem: number, fixada: boolean) {
    return this.mudarMensagem(canal, mensagem, 'fixada', { fixada })
  }

  async silenciarCanal(canal: number, silenciado: boolean) {
    return semDados(await this.eBuscar('PUT', `/canais/${parte(canal)}/silenciado`, { silenciado }))
  }

  private async mudarMensagem(canal: number, mensagem: number, o_que: string, corpo: object) {
    const resposta = await this.opcoes.pedir('PUT', `/canais/${parte(canal)}/mensagens/${parte(mensagem)}/${o_que}`, corpo)
    if (resposta.ok) this.opcoes.aoMudarCanal(canal)
    return semDados(resposta)
  }

  private async convite(metodo: string, servidor: string) {
    const caminho = `/servidores/${parte(servidor)}/convite`
    const resposta = await this.opcoes.pedir<{ convite: string | null; links?: LinkDeConvite[] }>(metodo, caminho)
    return comDados(resposta, ({ convite, links = [] }) => ({ convite, links }))
  }

  /** Espera a lista nova, para a tela já encontrar o que acabou de ser criado. */
  private async mudarLista<T extends { id: string | number }>(resposta: Resposta<T>) {
    if (resposta.ok) await this.buscar()
    return comDados(resposta, ({ id }) => ({ id }) as Pick<T, 'id'>)
  }

  private async eBuscar(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<unknown>> {
    const resposta = await this.opcoes.pedir(metodo, caminho, corpo)
    // Mesmo com uma recusa, a lista pode estar velha.
    this.mudancas++
    await this.buscar()
    return resposta
  }

  private comFoto<P extends { id: string; avatar: string | null }>(pessoa: P): P {
    const { foto } = this.opcoes
    return foto && pessoa.avatar ? { ...pessoa, avatar: foto(pessoa.id, pessoa.avatar) } : pessoa
  }

  private acharCanal(id: number): Canal | undefined {
    return this.lista.flatMap((s) => s.canais).find((c) => c.id === id)
  }

  private contar(id: number, mudar: (novas: number) => number): void {
    const novas = this.acharCanal(id)?.novas
    if (novas === undefined || mudar(novas) === novas) return
    this.mudarCanal(id, { novas: mudar(novas) })
  }

  private mudarCanal(id: number, mudanca: Partial<Canal>): void {
    this.lista = this.lista.map((s) => ({
      ...s,
      canais: s.canais.map((c) => (c.id === id ? { ...c, ...mudanca } : c))
    }))
    this.publicar()
  }

  private naTela(): ServidorNaTela[] {
    return this.lista.map(({ avisos: _, canais, ...servidor }) => ({
      ...servidor,
      canais: canais.map(({ pessoas, quando: __, ...canal }) => ({
        ...canal,
        ...(pessoas && { pessoas: this.opcoes.voz?.naSala(pessoas) ?? [] })
      })),
      vez: this.mudancas
    }))
  }

  private publicar(): void {
    this.opcoes.seguir(this.lista.map((s) => s.avisos))
    this.opcoes.aoMudar(this.naTela())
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
      const { vez } = this
      const resposta = await this.opcoes.pedir<VozNoServidor & { servidores: Servidor[]; bloqueadas?: string[] }>('GET', '/servidores')
      if (vez !== this.vez) {
        // Quem saiu e entrou de novo precisa da própria lista.
        this.buscarDeNovo = this.ligado
      } else if (resposta.ok) {
        this.eu = resposta.dados.eu
        this.lista = resposta.dados.servidores
        // Falta nos servidores mais antigos.
        this.bloqueadas = new Set(resposta.dados.bloqueadas)
        for (const { canais } of this.lista) for (const { id, ultima } of canais) this.ultimas.set(id, ultima)
        this.opcoes.voz?.receber(resposta.dados)
        this.publicar()
      }
    } while (this.buscarDeNovo && this.ligado)
    clearTimeout(this.espera)
    if (this.ligado) this.espera = setTimeout(() => void this.buscar(), INTERVALO_MS)
  }
}
