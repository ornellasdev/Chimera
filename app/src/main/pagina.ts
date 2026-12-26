import type {
  AlertaNaTela,
  AnaliseEscrita,
  AnaliseNaTela,
  AnalisesNaTela,
  ApiDaPagina,
  FiltroDasAnalises,
  ListaDaSteam,
  LugarFora,
  ModNaTela,
  OfertaNaTela,
  PaginaNaTela,
  Resultado,
  ResultadoCom
} from '../compartilhado/api'
import type { Resposta } from './conta'
import type { ConquistaNaLoja, LojaSteam } from './loja-steam'
import type { DoSave } from '../compartilhado/progresso'
import { t } from '../compartilhado/idioma'

function enderecoHttp(endereco: string): boolean {
  try {
    const { protocol } = new URL(endereco)
    return protocol === 'https:' || protocol === 'http:'
  } catch {
    return false
  }
}

interface Opcoes {
  loja: LojaSteam
  pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  /** Jogo da biblioteca. Só os da Steam já dizem o número na loja. */
  achar(jogo: string): { nome: string; appId: string | null } | null
  abrir(endereco: string): Promise<unknown>
  /** Se as páginas da Steam abrem no programa dela, e não no navegador. */
  noProgramaDaSteam?(): boolean
  /** Troca o endereço de uma imagem ou de um vídeo por um que a interface consiga abrir. */
  midia?(endereco: string): string
  /** O que o save deste jogo já provou, ou `null` se o Kymera não souber lê-lo. */
  doSave?(jogo: string, buscar: (appId: string) => Promise<ConquistaNaLoja[]>): Promise<DoSave | null>
  /** Troca o endereço da foto de quem escreveu. */
  foto?(pessoa: string, avatar: string): string
}

const APP_ID = /^[1-9]\d{0,9}$/
const SEM_STEAM = { ok: false, erro: 'A loja da Steam não respondeu. Tente de novo em alguns minutos.' } as const
const INVALIDO = { ok: false, erro: 'Jogo inválido.' } as const

const semDados = (resposta: Resposta<unknown>): Resultado => (resposta.ok ? { ok: true } : resposta)
/** Para comparar nomes sem depender de maiúsculas, espaços nem marcas registradas. */
const simples = (nome: string) => nome.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** O que a página de um jogo mostra, no computador e no celular. */
export class Pagina implements ApiDaPagina {
  /** Número na loja da Steam dos jogos que não vieram dela, pelo nome. */
  private readonly achados = new Map<string, Promise<string | null>>()
  /** Endereços que o servidor mandou, os únicos de outras lojas que a interface pode abrir. */
  private readonly ofertas = new Set<string>()

  constructor(private readonly opcoes: Opcoes) {}

  async ver(jogo: string): Promise<ResultadoCom<{ pagina: PaginaNaTela | null }>> {
    const achado = this.opcoes.achar(jogo)
    if (!achado) return { ok: false, erro: 'Esse jogo não está mais na biblioteca.' }
    try {
      const appId = achado.appId ?? (await this.acharPeloNome(achado.nome))
      return appId ? await this.verDaLoja(appId) : { ok: true, pagina: null }
    } catch (erro) {
      console.error('Loja da Steam:', erro)
      return SEM_STEAM
    }
  }

  async verDaLoja(appId: string): Promise<ResultadoCom<{ pagina: PaginaNaTela | null }>> {
    if (!APP_ID.test(appId)) return INVALIDO
    try {
      const pagina = await this.opcoes.loja.pagina(appId)
      return {
        ok: true,
        pagina: pagina && {
          ...pagina,
          capa: this.midia(pagina.capa),
          arte: this.midia(pagina.arte),
          capturas: pagina.capturas.map((c) => ({ ...c, miniatura: this.midia(c.miniatura), inteira: this.midia(c.inteira) })),
          trailers: pagina.trailers.map((t) => ({ ...t, imagem: this.midia(t.imagem), video: this.midia(t.video) }))
        }
      }
    } catch (erro) {
      console.error('Loja da Steam:', erro)
      return SEM_STEAM
    }
  }

  async buscar(texto: string) {
    const busca = texto.trim().slice(0, 100)
    if (!busca) return { ok: true as const, jogos: [] }
    try {
      const jogos = await this.opcoes.loja.procurar(busca)
      return { ok: true as const, jogos: jogos.map((j) => ({ ...j, capa: this.midia(j.capa) })) }
    } catch (erro) {
      console.error('Busca na Steam:', erro)
      return SEM_STEAM
    }
  }

  async outrasLojas(appId: string): Promise<ResultadoCom<{ ofertas: OfertaNaTela[] | null }>> {
    if (!APP_ID.test(appId)) return INVALIDO
    const resposta = await this.opcoes.pedir<{ ofertas: OfertaNaTela[] | null }>('GET', `/jogos/${appId}/precos`)
    if (!resposta.ok) return resposta
    const { ofertas } = resposta.dados
    for (const { endereco } of ofertas ?? []) {
      if (enderecoHttp(endereco)) this.ofertas.add(endereco)
    }
    return { ok: true, ofertas }
  }

  async analises(appId: string, { ordem, recomenda }: FiltroDasAnalises, pular: number): Promise<ResultadoCom<AnalisesNaTela>> {
    if (!APP_ID.test(appId)) return INVALIDO
    const filtro = new URLSearchParams({ ordem, pular: String(pular) })
    if (recomenda !== null) filtro.set('recomenda', recomenda ? 'sim' : 'nao')
    const resposta = await this.opcoes.pedir<AnalisesNaTela>('GET', `/jogos/${appId}/analises?${filtro}`)
    if (!resposta.ok) return resposta
    const comFoto = (a: AnaliseNaTela): AnaliseNaTela => {
      const { autor } = a
      const foto = autor?.avatar && this.opcoes.foto ? this.opcoes.foto(autor.id, autor.avatar) : autor?.avatar
      return { ...a, id: String(a.id), autor: autor && { ...autor, avatar: foto ?? null } }
    }
    const { minha, analises, ...resto } = resposta.dados
    return { ok: true, ...resto, minha: minha && comFoto(minha), analises: analises.map(comFoto) }
  }

  async analisesDaSteam(appId: string, filtro: FiltroDasAnalises, proxima?: string) {
    if (!APP_ID.test(appId)) return INVALIDO
    try {
      return { ok: true as const, ...(await this.opcoes.loja.analises(appId, filtro, proxima)) }
    } catch (erro) {
      console.error('Análises da Steam:', erro)
      return { ok: false as const, erro: 'As análises da Steam não responderam. Tente de novo em alguns minutos.' }
    }
  }

  async escreverAnalise(appId: string, analise: AnaliseEscrita): Promise<Resultado> {
    if (!APP_ID.test(appId)) return INVALIDO
    return semDados(await this.opcoes.pedir('PUT', `/jogos/${appId}/analise`, analise))
  }

  async apagarAnalise(id: string): Promise<Resultado> {
    return semDados(await this.opcoes.pedir('DELETE', `/analises/${encodeURIComponent(id)}`))
  }

  async votar(id: string, util: boolean): Promise<Resultado> {
    return semDados(await this.opcoes.pedir('PUT', `/analises/${encodeURIComponent(id)}/voto`, { util }))
  }

  async mods(appId: string, busca: string, pagina: number): Promise<ResultadoCom<{ total: number; mods: ModNaTela[] }>> {
    if (!APP_ID.test(appId)) return INVALIDO
    const filtro = new URLSearchParams({ busca, pagina: String(pagina) })
    const resposta = await this.opcoes.pedir<{ total: number; mods: ModNaTela[] }>('GET', `/jogos/${appId}/mods?${filtro}`)
    if (!resposta.ok) return resposta
    const { total, mods } = resposta.dados
    return { ok: true, total, mods: mods.map((m) => ({ ...m, imagem: this.midia(m.imagem) })) }
  }

  async conquistas(jogo: string): Promise<ResultadoCom<{ lista: ListaDaSteam | null }>> {
    const achado = this.opcoes.achar(jogo)
    if (!achado) return { ok: false, erro: 'Esse jogo não está mais na biblioteca.' }
    const pedidas = new Map<string, Promise<ConquistaNaLoja[]>>()
    const buscar = (appId: string) => {
      const pedida = pedidas.get(appId) ?? this.opcoes.loja.conquistas(appId)
      pedidas.set(appId, pedida)
      return pedida
    }
    try {
      const doSave = (await this.opcoes.doSave?.(jogo, buscar)) ?? null
      const appId = doSave?.appId ?? achado.appId ?? (await this.acharPeloNome(achado.nome))
      if (!appId) return { ok: true, lista: null }
      const todas = (await buscar(appId)).map((c) => ({ ...c, feita: c.id in (doSave?.feitas ?? {}) }))
      const visiveis = todas.filter((c) => c.feita || !c.secreta)
      return {
        ok: true,
        lista: {
          automatica: doSave !== null,
          secretas: todas.length - visiveis.length,
          conquistas: visiveis.map(({ id, nome, descricao, icone, raridade, feita }) => ({
            nome,
            descricao,
            icone: this.midia(icone),
            raridade,
            feita,
            feitaEm: doSave?.feitas[id]?.feitaEm ?? null
          }))
        }
      }
    } catch (erro) {
      console.error('Conquistas da Steam:', erro)
      return SEM_STEAM
    }
  }

  async verAlertas(): Promise<ResultadoCom<{ alertas: AlertaNaTela[] }>> {
    const resposta = await this.opcoes.pedir<{ alertas: { jogo: string; centavos: number }[] }>('GET', '/alertas')
    if (!resposta.ok) return resposta
    const pedidos = resposta.dados.alertas
    try {
      const precos = await this.opcoes.loja.precos(pedidos.map((a) => a.jogo))
      return {
        ok: true,
        alertas: pedidos.map(({ jogo, centavos }) => {
          const achado = precos.get(jogo)
          const preco = achado?.preco ?? null
          const chegou = achado?.gratis === true || (preco !== null && preco.centavos <= centavos)
          return { appId: jogo, nome: achado?.nome ?? t('Jogo fora da loja'), centavos, preco, chegou }
        })
      }
    } catch (erro) {
      console.error('Preços dos alertas:', erro)
      return SEM_STEAM
    }
  }

  async criarAlerta(appId: string, centavos: number): Promise<Resultado> {
    if (!APP_ID.test(appId)) return INVALIDO
    return semDados(await this.opcoes.pedir('PUT', `/jogos/${appId}/alerta`, { centavos }))
  }

  async apagarAlerta(appId: string): Promise<Resultado> {
    if (!APP_ID.test(appId)) return INVALIDO
    return semDados(await this.opcoes.pedir('DELETE', `/jogos/${appId}/alerta`))
  }

  async abrirFora(lugar: LugarFora): Promise<Resultado> {
    const endereco = this.endereco(Object(lugar))
    if (!endereco) return { ok: false, erro: 'Esse endereço não é conhecido.' }
    try {
      await this.opcoes.abrir(endereco)
      return { ok: true }
    } catch (erro) {
      console.error('Não foi possível abrir a página:', erro)
      return { ok: false, erro: 'Não foi possível abrir a página.' }
    }
  }

  private endereco(lugar: LugarFora): string | null {
    const daSteam = (endereco: string) => (this.opcoes.noProgramaDaSteam?.() ? `steam://openurl/${endereco}` : endereco)
    const nome = 'nome' in lugar ? encodeURIComponent(String(lugar.nome).slice(0, 100)) : ''
    switch (lugar.tipo) {
      case 'steam':
        return APP_ID.test(lugar.appId) ? daSteam(`https://store.steampowered.com/app/${lugar.appId}`) : null
      case 'oficina':
        return APP_ID.test(lugar.appId) ? daSteam(`https://steamcommunity.com/app/${lugar.appId}/workshop/`) : null
      case 'mod':
        return /^\d{1,20}$/.test(lugar.id) ? daSteam(`https://steamcommunity.com/sharedfiles/filedetails/?id=${lugar.id}`) : null
      case 'oferta':
        return this.ofertas.has(lugar.endereco) && enderecoHttp(lugar.endereco) ? lugar.endereco : null
      case 'xbox':
        return `https://www.xbox.com/pt-BR/search?q=${nome}`
      case 'playstation':
        return `https://store.playstation.com/pt-br/search/${nome}`
      case 'nexus':
        return 'https://www.nexusmods.com/games'
      case 'ggdeals':
        return 'https://gg.deals/'
      default:
        return null
    }
  }

  /** Só aceita um nome igual, e de um jogo só. Uma página do jogo errado seria pior que nenhuma. */
  private acharPeloNome(nome: string): Promise<string | null> {
    const procurado = simples(nome)
    let achado = this.achados.get(procurado)
    if (!achado) {
      // O nome do jogo aqui pode estar em inglês, e o da loja, traduzido, ou o contrário.
      achado = Promise.all((['pt', 'en'] as const).map((qual) => this.opcoes.loja.procurar(nome, qual))).then((buscas) => {
        const iguais = new Set(buscas.flat().filter((j) => simples(j.nome) === procurado).map((j) => j.appId))
        return iguais.size === 1 ? [...iguais][0]! : null
      })
      this.achados.set(procurado, achado)
      achado.catch(() => this.achados.delete(procurado))
    }
    return achado
  }

  private midia<T extends string | null>(endereco: T): T {
    return (endereco && this.opcoes.midia ? this.opcoes.midia(endereco) : endereco) as T
  }
}
