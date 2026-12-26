import {
  PREFIXO_RETRO,
  type ConquistaFeita,
  type ConquistaNaTela,
  type Conquistas,
  type EmuladorAberto,
  type JogoDoRetro,
  type LugarDoRetro,
  type Resultado,
  type ResultadoConquistas,
  type RetroNaTela
} from '../compartilhado/api'
import type { Resposta } from './conta'

const SITE = 'https://retroachievements.org'
const IMAGENS = 'https://media.retroachievements.org'
const ESPERA_MS = 20_000
/** O emulador avisa o site a cada dois minutos, então perguntar mais do que isto não adianta. */
const INTERVALO_MS = 60_000
/** Para quem volta ao Kymera. O site pede que os aplicativos não perguntem à toa. */
const VALIDADE_MS = 10 * 60_000
/** Sem notícia do emulador por este tempo, o último jogo já não é o de agora. */
const JOGANDO_MS = 5 * 60_000
const JOGOS_POR_PEDIDO = 500
const MAIOR_LISTA = 5000
/** O site manda no máximo 500 conquistas por pedido, das mais antigas para as mais novas. */
const CONQUISTAS_POR_PEDIDO = 500
const MAIS_PEDIDOS_DE_CONQUISTAS = 20
/** O intervalo entre as perguntas ao Kymera sobre a ligação. */
const INTERVALO_DA_CONTA_MS = 60_000
const IMAGEM = /^\/(Images|Badge|UserPic)\/[\w.-]+\.(png|jpg|webp)$/

const OK: Resultado = { ok: true }
const SEM_CONTA = { ok: false, erro: 'Ligue a sua conta do RetroAchievements primeiro.' } as const

interface Feita {
  id: number
  jogo: number
  nome: string
  descricao: string | null
  icone: string | null
  feitaEm: string
  /** Falta enquanto o Kymera não perguntou ao site. */
  raridade?: number | null
}

/** O que fica neste aparelho. A chave só lê: com ela, ninguém desbloqueia conquistas nem entra na conta. */
export interface DadosDoRetro {
  chave: string
  /** O nome pode mudar no site. O ULID, não. */
  ulid: string
  nome: string
  foto: string | null
  pontos: number
  pontosCasuais: number
  jogos: JogoDoRetro[]
  /** Todas as feitas. Até a 0.36.0, só as do último mês. */
  recentes: Feita[]
  /** A conta do Kymera já tem esta ligação. `false` enquanto falta mandar, e ausente até a 0.44.0. */
  naConta?: boolean
}

export interface GuardaDoRetro {
  ler(): Promise<DadosDoRetro | null>
  gravar(dados: DadosDoRetro): Promise<void>
  apagar(): Promise<void>
}

/** O que a pessoa fez entre abrir e fechar o emulador. */
export interface ResumoDaPartida {
  quantas: number
  /** Nome do jogo, ou `null` se foram vários. */
  jogo: string | null
}

interface Opcoes {
  versao: string
  buscar(url: string, opcoes?: RequestInit): Promise<Response>
  /** Abre uma página do site no navegador da pessoa. */
  abrir(endereco: string): Promise<unknown>
  /** Endereço com que a interface mostra uma imagem do site. */
  imagem?(caminho: string): string
  aoMudar(estado: RetroNaTela): void
  aoTerminarPartida?(resumo: ResumoDaPartida): void
  endereco?: string
  /** Pedido ao servidor do Kymera, que leva a ligação aos outros aparelhos da pessoa. */
  conta?<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
}

interface Ligacao {
  usuario: string
  chave: string
}

class ErroDoRetro extends Error {}

/** O site escreve as datas em UTC, sem dizer. */
function lerData(texto: unknown): string | null {
  if (typeof texto !== 'string' || !texto) return null
  const data = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(texto) ? texto : `${texto.replace(' ', 'T')}Z`)
  return Number.isNaN(data.getTime()) ? null : data.toISOString()
}

/** Quantos por cento dos jogadores têm a conquista. */
function lerRaridade(jogo: any, conquista: any): number | null {
  const jogadores = numero(jogo?.NumDistinctPlayers)
  return jogadores > 0 ? (numero(conquista.NumAwarded) / jogadores) * 100 : null
}

const numero = (valor: unknown) => Number(valor) || 0
const lista = (valor: unknown): any[] => (Array.isArray(valor) ? valor : [])

/** Endereço de uma imagem do site, ou `null` se o caminho não for de uma. */
export const enderecoDaImagem = (caminho: string) => (IMAGEM.test(caminho) ? IMAGENS + caminho : null)

/** Deixa iguais o nome do site e o do arquivo, como "Legend of Zelda, The (USA)" e "The Legend of Zelda". */
export function simplificarNome(nome: string): string {
  return nome
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\bthe\b/g, ' ')
    .replace(/[^\p{L}\p{N}]/gu, '')
}

/** O jogo do site com o mesmo nome. Se houver mais de um, como em dois consoles, não dá para saber qual é. */
export function acharPeloNome(jogos: JogoDoRetro[], nome: string): JogoDoRetro | null {
  const procurado = simplificarNome(nome)
  if (!procurado) return null
  const achados = jogos.filter(
    (j) => !/\[subset/i.test(j.nome) && j.nome.split('|').some((parte) => simplificarNome(parte) === procurado)
  )
  return achados.length === 1 ? achados[0]! : null
}

/**
 * Conta da pessoa no RetroAchievements, pela API pública do site, que só lê. Quem confere e desbloqueia as
 * conquistas é o emulador.
 */
export class Retro {
  private guarda: GuardaDoRetro | null = null
  private dono: string | null = null
  private dados: DadosDoRetro | null = null
  /** Troca a cada conta, para uma resposta atrasada não aparecer na conta seguinte. */
  private vez = {}
  private pronto: Promise<void> = Promise.resolve()
  private erro: string | null = null
  private pedido: Promise<Resultado> | null = null
  private atualizadoEm = 0
  /** Depois de ler todas as conquistas uma vez, o Kymera só pede as novas. */
  private leuTodas = false
  private sincronizadoEm = 0
  private emulador: EmuladorAberto | null = null
  private abertoEm = 0
  private jogando: { jogo: number; nome: string; console: string } | null = null
  /** O jogo e a contagem da última pergunta. */
  private vista = ''
  private relogio: ReturnType<typeof setInterval> | undefined

  constructor(private readonly opcoes: Opcoes) {}

  /** Passa para a conta do Kymera aberta. Sem ninguém nela, nada aparece. */
  usar(dono: string | null, guarda: GuardaDoRetro | null): Promise<void> {
    if (dono === this.dono) return this.pronto
    this.dono = dono
    this.guarda = guarda
    this.limpar()
    this.sincronizadoEm = 0
    const { vez } = this
    this.pronto = (guarda?.ler() ?? Promise.resolve(null))
      .catch((erro) => {
        console.error('RetroAchievements:', erro)
        return null
      })
      .then((dados) => {
        if (this.vez !== vez) return
        this.dados = dados
        this.avisar()
        this.acompanhar()
        void this.sincronizar()
      })
    return this.pronto
  }

  get ligada(): boolean {
    return this.dados !== null
  }

  /** O jogo aberto no emulador agora, segundo o site. */
  get jogoAberto(): string | null {
    return this.jogando?.nome ?? null
  }

  async ver(): Promise<RetroNaTela> {
    await this.pronto
    void this.sincronizar()
    return this.naTela()
  }

  async ligar(nome: string, chave: string): Promise<Resultado> {
    await this.pronto
    if (!this.guarda) return { ok: false, erro: 'Entre na sua conta do Kymera primeiro.' }
    const pessoa = String(nome).trim()
    const segredo = String(chave).trim()
    if (!pessoa || !segredo) return { ok: false, erro: 'Preencha o nome e a chave.' }
    const resultado = await this.abrir(pessoa, segredo, false)
    if (resultado.ok) await this.mandar()
    return resultado
  }

  /** Desliga em todos os aparelhos. Sem o servidor, a ligação voltaria sozinha, então nada muda. */
  async desligar(): Promise<Resultado> {
    await this.pronto
    const resposta = await this.opcoes.conta?.('DELETE', '/retro')
    if (resposta && !resposta.ok) return { ok: false, erro: resposta.erro }
    await this.esquecer()
    return OK
  }

  /** Apaga só o que está neste aparelho. */
  async esquecer(): Promise<void> {
    this.limpar()
    await this.guarda?.apagar()
    this.avisar()
  }

  /** Lê de novo o perfil, a lista de jogos e as conquistas feitas. */
  async atualizar(): Promise<Resultado> {
    await this.pronto
    if (!this.dados) return SEM_CONTA
    if (!this.pedido) {
      const pedido = this.atualizarAgora().finally(() => {
        // Outra conta pode ter começado o próprio pedido.
        if (this.pedido !== pedido) return
        this.pedido = null
        this.avisar()
      })
      this.pedido = pedido
      this.avisar()
    }
    return this.pedido
  }

  async atualizarSeVelho(): Promise<void> {
    await this.pronto
    await this.sincronizar()
    if (this.dados && Date.now() - this.atualizadoEm > VALIDADE_MS) await this.atualizar()
  }

  /** Cada conquista de um jogo do site. */
  async verJogo(id: number): Promise<ResultadoConquistas> {
    await this.pronto
    const { dados } = this
    if (!dados) return SEM_CONTA
    try {
      const jogo = await this.lerJogo(dados, Number(id))
      const conquistas = Object.values((jogo?.Achievements ?? {}) as Record<string, any>)
        .sort((a, b) => numero(a.DisplayOrder) - numero(b.DisplayOrder))
        .map((c): ConquistaNaTela => {
          const feitaEm = lerData(c.DateEarnedHardcore) ?? lerData(c.DateEarned)
          return {
            nome: String(c.Title),
            descricao: c.Description || null,
            icone: this.imagem(`/Badge/${c.BadgeName}${feitaEm ? '' : '_lock'}.png`),
            feita: feitaEm !== null,
            feitaEm,
            raridade: lerRaridade(jogo, c),
            fonte: 'retro'
          }
        })
      return { ok: true, conquistas }
    } catch (erro) {
      return this.explicar(erro)
    }
  }

  async abrirFora(lugar: LugarDoRetro): Promise<Resultado> {
    const paginas = { inicio: '/', chave: '/controlpanel.php', emuladores: '/downloads' }
    const caminho =
      typeof lugar === 'number' && Number.isInteger(lugar)
        ? `/game/${lugar}`
        : Object.hasOwn(paginas, lugar)
          ? paginas[lugar as keyof typeof paginas]
          : null
    if (!caminho) return { ok: false, erro: 'Página desconhecida.' }
    try {
      await this.opcoes.abrir(SITE + caminho)
      return OK
    } catch {
      return { ok: false, erro: 'Não foi possível abrir o navegador.' }
    }
  }

  /** O emulador aberto neste computador, ou `null`. */
  mudarEmulador(emulador: EmuladorAberto | null): void {
    if (emulador?.nome === this.emulador?.nome) return
    const antes = this.emulador
    this.emulador = emulador
    if (!antes) this.abertoEm = Date.now()
    if (emulador) this.acompanhar()
    else void this.terminarPartida()
    this.avisar()
  }

  // Jogos da biblioteca

  contagem(nome: string): Conquistas | null {
    const jogo = this.doNome(nome)
    return jogo && { feitas: jogo.feitas, total: jogo.total }
  }

  async verPeloNome(nome: string): Promise<ResultadoConquistas> {
    const jogo = this.doNome(nome)
    return jogo ? this.verJogo(jogo.id) : { ok: false, erro: 'O RetroAchievements não tem mais esse jogo na sua lista.' }
  }

  /** Todas as conquistas feitas. As de um jogo que está em `daBiblioteca` levam o id dele. */
  colecao(daBiblioteca: { id: string; nome: string }[] = []): ConquistaFeita[] {
    if (!this.dados) return []
    const ids = new Map(daBiblioteca.map(({ id, nome }) => [this.doNome(nome)?.id, id]))
    const jogos = new Map(this.dados.jogos.map((j) => [j.id, j]))
    return this.dados.recentes.flatMap(({ jogo: numero, nome, descricao, icone, feitaEm, raridade }) => {
      const id = ids.get(numero)
      const jogo = jogos.get(numero)
      if (!jogo) return []
      return {
        jogo: id ?? PREFIXO_RETRO + numero,
        ...(id === undefined && { deFora: { nome: jogo.nome, capa: jogo.icone && this.imagem(jogo.icone) } }),
        nome,
        descricao,
        icone: icone && this.imagem(icone),
        feitaEm,
        raridade: raridade ?? null,
        fonte: 'retro' as const
      }
    })
  }

  private doNome(nome: string): JogoDoRetro | null {
    const jogo = this.dados && acharPeloNome(this.dados.jogos, nome)
    return jogo && jogo.total > 0 ? jogo : null
  }

  // Por dentro

  private async abrir(usuario: string, chave: string, naConta: boolean): Promise<Resultado> {
    const { vez } = this
    try {
      const perfil = await this.pedir('GetUserProfile', { u: usuario }, chave)
      if (!perfil?.User) throw new ErroDoRetro('O RetroAchievements não tem ninguém com esse nome.')
      if (this.vez !== vez) return OK
      // O que ainda estiver chegando da ligação anterior não vale para esta.
      this.limpar()
      this.dados = { chave, jogos: [], recentes: [], naConta, ...this.lerPerfil(perfil) }
      await this.guardar()
      this.avisar()
      this.acompanhar()
      void this.atualizar()
      return OK
    } catch (erro) {
      return this.explicar(erro)
    }
  }

  /** Deixa este aparelho com a ligação que está na conta do Kymera, que pode ter mudado em outro. */
  private async sincronizar(): Promise<void> {
    const { vez, dados, opcoes } = this
    if (!opcoes.conta || !this.guarda || Date.now() - this.sincronizadoEm < INTERVALO_DA_CONTA_MS) return
    this.sincronizadoEm = Date.now()
    // A pessoa ligou aqui por último, sem o servidor responder.
    if (dados?.naConta === false) return this.mandar()
    const resposta = await opcoes.conta<{ ligacao: Ligacao | null }>('GET', '/retro')
    if (this.vez !== vez) return
    if (!resposta.ok) {
      // O servidor não consegue mais abrir a que guardou.
      if (resposta.status === 409) await this.mandar()
      else this.sincronizadoEm = 0
      return
    }
    const { ligacao } = resposta.dados
    if (!ligacao) {
      if (dados?.naConta) await this.esquecer()
      else await this.mandar()
    } else if (dados?.ulid !== ligacao.usuario || dados.chave !== ligacao.chave) {
      await this.abrir(ligacao.usuario, ligacao.chave, true)
    } else if (!dados.naConta) {
      this.dados!.naConta = true
      await this.guardar()
    }
  }

  private async mandar(): Promise<void> {
    const { vez, dados, opcoes } = this
    if (!dados || !opcoes.conta) return
    const ligacao: Ligacao = { usuario: dados.ulid, chave: dados.chave }
    const resposta = await opcoes.conta('PUT', '/retro', ligacao)
    if (!resposta.ok || this.vez !== vez) return
    this.dados!.naConta = true
    await this.guardar()
  }

  private naTela(): RetroNaTela {
    const { dados, jogando } = this
    return {
      conta: dados && {
        nome: dados.nome,
        foto: dados.foto && this.imagem(dados.foto),
        pontos: dados.pontos,
        pontosCasuais: dados.pontosCasuais
      },
      atualizando: this.pedido !== null,
      erro: this.erro,
      emulador: this.emulador,
      jogando: jogando && { nome: jogando.nome, console: jogando.console },
      jogos: (dados?.jogos ?? []).map((j) => ({ ...j, icone: j.icone && this.imagem(j.icone) }))
    }
  }

  private avisar(): void {
    this.opcoes.aoMudar(this.naTela())
  }

  private limpar(): void {
    this.vez = {}
    this.dados = null
    this.erro = null
    this.pedido = null
    this.atualizadoEm = 0
    this.leuTodas = false
    this.jogando = null
    this.vista = ''
    // Quem olha os programas abertos conta de novo.
    this.emulador = null
    clearInterval(this.relogio)
    this.relogio = undefined
  }

  private imagem(caminho: string): string | null {
    const endereco = enderecoDaImagem(caminho)
    return endereco && (this.opcoes.imagem?.(caminho) ?? endereco)
  }

  /** Pergunta ao site de tempos em tempos, só com um emulador aberto. */
  private acompanhar(): void {
    if (!this.dados || !this.emulador?.temConquistas || this.relogio) return
    this.relogio = setInterval(() => void this.olhar(), INTERVALO_MS)
    void this.olhar()
  }

  /** Um pedido só diz o jogo de agora e quantas conquistas ele tem. */
  private async olhar(): Promise<void> {
    const { dados, vez } = this
    if (!dados) return
    try {
      const [ultimo] = lista(await this.pedir('GetUserRecentlyPlayedGames', { u: dados.ulid, c: '1' }, dados.chave))
      if (this.vez !== vez || !this.emulador) return
      const agora = ultimo && Date.now() - Date.parse(lerData(ultimo.LastPlayed) ?? '') < JOGANDO_MS
      this.jogando = agora
        ? { jogo: ultimo.GameID, nome: String(ultimo.Title), console: String(ultimo.ConsoleName) }
        : null
      const conhecido = this.dados?.jogos.find((j) => j.id === ultimo?.GameID)
      this.avisar()
      // Se a contagem dos dois pedidos for diferente no site, a lista não é lida a cada minuto.
      const vista = `${ultimo?.GameID} ${ultimo?.NumAchieved}`
      const mudou = vista !== this.vista && numero(ultimo?.NumAchieved) !== (conhecido?.feitas ?? 0)
      this.vista = vista
      if (agora && mudou) await this.atualizar()
    } catch (erro) {
      // A próxima pergunta pode dar certo, então a falha não vira aviso.
      console.error('RetroAchievements:', erro instanceof ErroDoRetro ? erro.message : 'sem resposta')
    }
  }

  private async terminarPartida(): Promise<void> {
    clearInterval(this.relogio)
    this.relogio = undefined
    this.jogando = null
    const { abertoEm, vez } = this
    // Um pedido que já estava no meio pode não ter a última conquista.
    await this.pedido
    if (this.vez !== vez || !this.dados || !(await this.atualizar()).ok || this.vez !== vez) return
    const novas = this.dados.recentes.filter((c) => Date.parse(c.feitaEm) >= abertoEm)
    if (novas.length === 0) return
    const nomes = new Set(novas.map((c) => c.jogo))
    const jogo = nomes.size === 1 ? this.dados.jogos.find((j) => j.id === novas[0]!.jogo)?.nome : null
    this.opcoes.aoTerminarPartida?.({ quantas: novas.length, jogo: jogo ?? null })
  }

  private async atualizarAgora(): Promise<Resultado> {
    const { dados, vez } = this
    if (!dados) return SEM_CONTA
    try {
      const [perfil, jogos, recentes] = await Promise.all([
        this.pedir('GetUserProfile', { u: dados.ulid }, dados.chave),
        this.listarJogos(dados),
        this.listarFeitas(dados)
      ])
      if (this.vez !== vez) return OK
      // A ligação pode ter ido para a conta enquanto o site respondia.
      this.dados = { ...this.dados!, ...this.lerPerfil(perfil), jogos, recentes }
      this.leuTodas = true
      this.erro = null
      this.atualizadoEm = Date.now()
      await this.guardar()
      // As conquistas aparecem sem esperar a raridade, que pede um jogo de cada vez.
      this.avisar()
      await this.buscarRaridades(this.dados)
      return OK
    } catch (erro) {
      const explicado = this.explicar(erro)
      if (this.vez === vez) this.erro = explicado.erro
      return explicado
    }
  }

  private async listarJogos({ ulid, chave }: DadosDoRetro): Promise<JogoDoRetro[]> {
    const jogos: JogoDoRetro[] = []
    for (let pulados = 0; pulados < MAIOR_LISTA; pulados += JOGOS_POR_PEDIDO) {
      const parametros = { u: ulid, c: String(JOGOS_POR_PEDIDO), o: String(pulados) }
      const parte = await this.pedir('GetUserCompletionProgress', parametros, chave)
      for (const j of lista(parte?.Results)) {
        // Sem conquistas, não há progresso para mostrar.
        if (numero(j.MaxPossible) === 0) continue
        jogos.push({
          id: numero(j.GameID),
          nome: String(j.Title),
          console: String(j.ConsoleName),
          icone: j.ImageIcon || null,
          feitas: numero(j.NumAwarded),
          total: numero(j.MaxPossible),
          ultima: lerData(j.MostRecentAwardedDate)
        })
      }
      if (pulados + JOGOS_POR_PEDIDO >= numero(parte?.Total)) break
    }
    return jogos.sort((a, b) => (b.ultima ?? '').localeCompare(a.ultima ?? ''))
  }

  private lerJogo({ ulid, chave }: DadosDoRetro, id: number): Promise<any> {
    return this.pedir('GetGameInfoAndUserProgress', { u: ulid, g: String(id) }, chave)
  }

  /** Na primeira vez, lê desde o começo. Depois, a partir da última. */
  private async listarFeitas({ ulid, chave, recentes }: DadosDoRetro): Promise<Feita[]> {
    const antigas = new Map(recentes.map((c) => [c.id, c]))
    const porId = new Map(this.leuTodas ? antigas : [])
    const segundos = (iso: string) => Math.floor(Date.parse(iso) / 1000)
    let desde = Math.max(0, ...[...porId.values()].map((c) => segundos(c.feitaEm)))
    // Um relógio atrasado não pode esconder a última conquista.
    const ate = Math.floor(Date.now() / 1000) + 24 * 3600
    for (let i = 0; i < MAIS_PEDIDOS_DE_CONQUISTAS; i++) {
      const parametros = { u: ulid, f: String(desde), t: String(ate) }
      const parte = lista(await this.pedir('GetAchievementsEarnedBetween', parametros, chave))
      let ultima = desde
      for (const c of parte) {
        const feitaEm = lerData(c.Date)
        if (!feitaEm) continue
        const id = numero(c.AchievementID)
        ultima = Math.max(ultima, segundos(feitaEm))
        // Quem repete uma conquista no modo hardcore pode aparecer duas vezes.
        if ((porId.get(id)?.feitaEm ?? '') >= feitaEm) continue
        porId.set(id, {
          id,
          jogo: numero(c.GameID),
          nome: String(c.Title),
          descricao: c.Description || null,
          icone: c.BadgeURL || null,
          feitaEm,
          raridade: antigas.get(id)?.raridade
        })
      }
      if (parte.length < CONQUISTAS_POR_PEDIDO || ultima === desde) break
      desde = ultima
    }
    return [...porId.values()]
  }

  /** Pergunta a raridade das conquistas que ainda não a têm. O que falhar fica para a próxima vez. */
  private async buscarRaridades(dados: DadosDoRetro): Promise<void> {
    const jogos = new Set(dados.recentes.filter((c) => c.raridade === undefined).map((c) => c.jogo))
    if (jogos.size === 0) return
    try {
      for (const id of jogos) {
        const jogo = await this.lerJogo(dados, id)
        if (this.dados !== dados) return
        for (const feita of dados.recentes) {
          if (feita.jogo !== id) continue
          const conquista = jogo?.Achievements?.[feita.id]
          feita.raridade = conquista ? lerRaridade(jogo, conquista) : null
        }
      }
    } catch (erro) {
      console.error('RetroAchievements:', erro instanceof ErroDoRetro ? erro.message : 'sem resposta')
    }
    if (this.dados === dados) await this.guardar()
  }

  private lerPerfil(perfil: any): Pick<DadosDoRetro, 'ulid' | 'nome' | 'foto' | 'pontos' | 'pontosCasuais'> {
    return {
      ulid: String(perfil.ULID ?? perfil.User),
      nome: String(perfil.User),
      foto: perfil.UserPic || null,
      pontos: numero(perfil.TotalPoints),
      pontosCasuais: numero(perfil.TotalSoftcorePoints)
    }
  }

  private async guardar(): Promise<void> {
    if (!this.dados) return
    await this.guarda?.gravar(this.dados).catch((erro) => console.error('RetroAchievements:', erro))
  }

  /** O endereço leva a chave da pessoa, então ele nunca entra em um erro nem no registro. */
  private async pedir(metodo: string, parametros: Record<string, string>, chave: string): Promise<any> {
    const endereco = `${this.opcoes.endereco ?? SITE}/API/API_${metodo}.php?${new URLSearchParams({ ...parametros, y: chave })}`
    let resposta: Response
    try {
      resposta = await this.opcoes.buscar(endereco, {
        headers: { 'User-Agent': `Kymera/${this.opcoes.versao}` },
        signal: AbortSignal.timeout(ESPERA_MS)
      })
    } catch {
      throw new ErroDoRetro('O RetroAchievements não respondeu. Tente de novo em alguns minutos.')
    }
    if (resposta.status === 401 || resposta.status === 403) {
      throw new ErroDoRetro('O RetroAchievements não aceitou a chave. Copie de novo a "Web API Key" do site.')
    }
    if (resposta.status === 404 || resposta.status === 422) {
      throw new ErroDoRetro('O RetroAchievements não achou esse nome. Confira como ele aparece no site.')
    }
    if (resposta.status === 429) throw new ErroDoRetro('O RetroAchievements pediu uma pausa. Tente de novo em alguns minutos.')
    if (!resposta.ok) throw new ErroDoRetro('O RetroAchievements falhou. Tente de novo em alguns minutos.')
    try {
      return await resposta.json()
    } catch {
      throw new ErroDoRetro('O RetroAchievements respondeu algo inesperado. Tente de novo em alguns minutos.')
    }
  }

  private explicar(erro: unknown): { ok: false; erro: string } {
    if (erro instanceof ErroDoRetro) return { ok: false, erro: erro.message }
    console.error('RetroAchievements:', erro)
    return { ok: false, erro: 'Algo deu errado com o RetroAchievements. Tente de novo.' }
  }
}
