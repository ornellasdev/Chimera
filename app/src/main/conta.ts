import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { dirname } from 'node:path'
import {
  PROTOCOLO_CAPA,
  PROVEDORES,
  type AssinaturaNaTela,
  type Verificacao,
  type ConquistaNaTela,
  type Conquistas,
  type ContaNaTela,
  type LoginNaTela,
  type MudancasDoPerfil,
  type Provedor,
  type Resultado,
  type ResultadoConquistas,
  type ResultadoLogin
} from '../compartilhado/api'
import { emParalelo, emPartes } from '../compartilhado/paralelo'
import { idioma, localidade } from '../compartilhado/idioma'
import { traduzirMensagem } from '../compartilhado/mensagens'

const PRAZO_LOGIN_MS = 10 * 60_000
const ESPERA_SERVIDOR_MS = 40_000
/** O máximo de jogos que o servidor aceita por pedido de conquistas. */
const JOGOS_POR_PEDIDO = 20
const PEDIDOS_JUNTOS = 3
const ESPERA_DOS_JOGOS_MS = 60_000

export interface JogoDaConta {
  appId: string
  nome: string
  minutosJogados: number
  ultimaVez: string | null
}

interface Perfil {
  /** Falta nas contas salvas até a versão 0.16.0. */
  id?: string
  /** `null` para quem não ligou a Steam. */
  steamId: string | null
  nome: string
  avatar: string | null
  /** Faltam nas contas salvas até a versão 0.15.0. */
  logins?: LoginNaTela[]
  semNome?: boolean
  /** Faltam nas contas salvas até a versão 0.20.0. */
  fotoEscolhida?: boolean
  descricao?: string
  fundo?: string | null
  /** Faltam nas contas salvas até a versão 0.23.0. */
  administra?: boolean
  assinatura?: AssinaturaNaTela | null
  /** Falta nas contas salvas até a versão 0.31.0. */
  verificacao?: Verificacao | null
}

/** Login que o servidor já confirmou. Só vira sessão junto com o verificador. */
interface Comprovante {
  codigo: string
  verificador: string
}

interface ConquistasGuardadas extends Conquistas {
  /** Tempo de jogo quando a consulta foi feita. Se ele mudar, pode haver conquistas novas. */
  minutosJogados: number
}

interface Guardado {
  token: string
  perfil: Perfil
  /** `null` quando os detalhes de jogos da conta são privados na Steam. */
  jogos: JogoDaConta[] | null
  /** Por jogo. O total é zero nos que não têm conquistas. */
  conquistas: Record<string, ConquistasGuardadas>
}

/** Protege a sessão no disco. */
export interface Cofre {
  cifrar(texto: string): Promise<string>
  decifrar(texto: string): Promise<string>
}

interface Opcoes {
  arquivo: string
  /** Endereço do servidor do Kymera, sem barra no fim, ou vazio para esconder o login. */
  servidor: string
  cofre: Cofre
  abrirNavegador(endereco: string): Promise<void>
  buscar?: (url: string, opcoes: RequestInit) => Promise<Response>
  aoMudar(): void
  /** Os jogos que a Steam não entregou no login chegaram. */
  aoReceberJogos?(): void
}

/** Chave que abre o Drive da pessoa por cerca de uma hora, e a que pede outra. */
export interface AcessoAoDrive {
  acesso: string
  segundos: number
  /** Cifrada pelo servidor, que só a aceita da mesma conta. */
  renovacao: string
}

export type Resposta<T> = { ok: true; dados: T } | { ok: false; erro: string; /** Só se o servidor respondeu. */ status?: number }

class ErroConta extends Error {
  constructor(
    mensagem: string,
    readonly sessaoVencida = false,
    readonly juntar = false,
    readonly status?: number
  ) {
    super(mensagem)
  }
}

const PAGINA = (texto: string) =>
  `<!doctype html><html lang="${localidade()}"><meta charset="utf-8"><title>Kymera</title>` +
  `<body style="background:#0c0e13;color:#f3f5f7;font:20px system-ui;display:grid;place-items:center;height:90vh">` +
  `<p>${texto}</p></body></html>`

function criarDesafio(): { verificador: string; desafio: string } {
  const verificador = randomBytes(32).toString('base64url')
  return { verificador, desafio: createHash('sha256').update(verificador).digest('base64url') }
}

/** Conta do Kymera, com o último perfil e os últimos jogos recebidos da Steam. */
export class Conta {
  private guardado: Guardado | null = null
  private cancelarLogin: (() => void) | null = null
  private abrindo = false
  private nivelPronto = false
  /** Sessão que está buscando conquistas agora. */
  private buscandoConquistas: string | null = null
  /** `null` até o servidor responder. */
  private provedores: Provedor[] | null = null
  private buscandoProvedores = false
  private humano: string | null = null
  /** O servidor sabe pedir acesso ao Google Drive. `null` até ele responder. */
  temDrive: boolean | null = null
  /** E-mail que recebeu o último código. */
  private email: string | null = null
  /** Login de outra conta, que espera a pessoa decidir se junta as duas. */
  private aJuntar: Comprovante | null = null
  private buscaDosJogos: NodeJS.Timeout | undefined

  constructor(private readonly opcoes: Opcoes) {}

  /** Traz a conta salva na última vez. */
  async carregar(): Promise<void> {
    this.guardado = await this.ler()
    if (!this.guardado) return
    this.nivelPronto = Object.keys(this.guardado.conquistas).length > 0
    this.opcoes.aoMudar()
  }

  get jogos(): JogoDaConta[] {
    return this.guardado?.jogos ?? []
  }

  conquistas(appId: string): Conquistas | null {
    const guardadas = this.guardado?.conquistas[appId]
    return guardadas?.total ? { feitas: guardadas.feitas, total: guardadas.total } : null
  }

  get avatar(): string | null {
    return this.guardado?.perfil.avatar ?? null
  }

  get id(): string | null {
    return this.guardado?.perfil.id ?? null
  }

  get steamId(): string | null {
    return this.guardado?.perfil.steamId ?? null
  }

  /** Muda a cada login, mesmo na mesma conta. */
  get sessao(): string | null {
    return this.guardado?.token ?? null
  }

  get conectada(): boolean {
    return this.guardado !== null
  }

  naTela(): ContaNaTela {
    const perfil = this.guardado?.perfil
    return {
      id: this.id,
      disponivel: this.opcoes.servidor !== '',
      entrando: this.cancelarLogin !== null,
      abrindo: this.abrindo,
      // Os servidores mais antigos só têm a Steam.
      provedores: this.provedores ?? ['steam'],
      humano: this.humano,
      logins: perfil?.logins ?? (perfil?.steamId ? [{ provedor: 'steam', rotulo: perfil.nome }] : []),
      semNome: perfil?.semNome ?? false,
      nome: perfil?.nome ?? null,
      // A interface não acessa a internet. O fim do endereço muda junto com a foto.
      avatar: this.avatar && `${PROTOCOLO_CAPA}://conta/${encodeURIComponent(this.avatar.split('/').pop()!)}`,
      fotoEscolhida: perfil?.fotoEscolhida ?? false,
      descricao: perfil?.descricao ?? '',
      fundo: perfil?.fundo ?? null,
      administra: perfil?.administra ?? false,
      assinatura: perfil?.assinatura ?? null,
      verificacao: perfil?.verificacao ?? null,
      jogosPrivados: this.guardado?.jogos === null,
      // Sem a Steam, não há conquistas para contar.
      nivelPronto: this.nivelPronto || !perfil?.steamId
    }
  }

  /** Pergunta ao servidor como dá para entrar. Sem resposta, tenta de novo na próxima chamada. */
  async buscarProvedores(): Promise<void> {
    if (this.provedores || this.buscandoProvedores || !this.opcoes.servidor) return
    this.buscandoProvedores = true
    try {
      const { provedores, drive, humano } = await this.pedir<{
        provedores: string[]
        drive?: boolean
        humano?: string | null
      }>('/entrar/opcoes', {})
      this.humano = humano ?? null
      this.temDrive = drive === true
      this.provedores = PROVEDORES.filter((p) => provedores.includes(p))
      this.opcoes.aoMudar()
    } catch (erro) {
      console.error('Formas de entrar:', erro)
    } finally {
      this.buscandoProvedores = false
    }
  }

  /** Abre o provedor no navegador e espera a pessoa entrar. */
  async entrar(provedor: Exclude<Provedor, 'email'>): Promise<ResultadoLogin> {
    if (!this.opcoes.servidor) return { ok: false, erro: 'O login ainda não está disponível.' }
    this.cancelarLogin?.()
    const { verificador, desafio } = criarDesafio()
    try {
      // Sem resposta, a pessoa cancelou.
      await this.esperarNavegador('/entrar', { provedor, desafio, ...(idioma() === 'en' && { idioma: 'en' }) }, (codigo) => this.concluir({ codigo, verificador }))
      return { ok: true }
    } catch (erro) {
      return this.falhar(erro)
    }
  }

  /**
   * Abre o Google para a pessoa deixar o Kymera guardar os saves no Drive dela. Devolve `null` se ela
   * cancelar.
   */
  async ligarDrive(): Promise<Resposta<AcessoAoDrive | null>> {
    this.cancelarLogin?.()
    const { verificador, desafio } = criarDesafio()
    try {
      const dados = await this.esperarNavegador('/drive/ligar', { desafio }, async (codigo) => {
        const resposta = await this.pedirComSessao<AcessoAoDrive>('POST', '/drive', { codigo, verificador })
        if (!resposta.ok) throw new ErroConta(resposta.erro)
        return resposta.dados
      })
      return { ok: true, dados }
    } catch (erro) {
      return this.falhar(erro)
    }
  }

  async pedirCodigoEmail(email: string, humano: string | null): Promise<Resultado> {
    try {
      await this.pedir('/email', { method: 'POST', body: JSON.stringify({ email, humano }) })
      this.email = email
      return { ok: true }
    } catch (erro) {
      return this.falhar(erro)
    }
  }

  async entrarComEmail(numero: string): Promise<ResultadoLogin> {
    if (!this.email) return { ok: false, erro: 'Peça um código primeiro.' }
    const { verificador, desafio } = criarDesafio()
    try {
      const { codigo } = await this.pedir<{ codigo: string }>('/email/conferir', {
        method: 'POST',
        body: JSON.stringify({ email: this.email, numero, desafio })
      })
      await this.concluir({ codigo, verificador })
      this.email = null
      return { ok: true }
    } catch (erro) {
      return this.falhar(erro)
    }
  }

  async juntar(): Promise<ResultadoLogin> {
    const comprovante = this.aJuntar
    if (!comprovante) return { ok: false, erro: 'O login venceu. Tente de novo.' }
    try {
      await this.concluir(comprovante, true)
      return { ok: true }
    } catch (erro) {
      return this.falhar(erro)
    }
  }

  async desligarLogin(provedor: Provedor): Promise<Resultado> {
    const resposta = await this.pedirComSessao<{ token: string }>('DELETE', `/logins/${provedor}`)
    if (!resposta.ok) return resposta
    return this.trocarSessao(resposta.dados.token)
  }

  async escolherNome(nome: string): Promise<Resultado> {
    const resposta = await this.pedirComSessao('PUT', '/nome', { nome })
    return resposta.ok ? this.atualizar() : resposta
  }

  async editarPerfil(mudancas: MudancasDoPerfil): Promise<Resultado> {
    const resposta = await this.pedirComSessao('PUT', '/perfil', mudancas)
    return resposta.ok ? this.atualizar() : resposta
  }

  /** Entra com o login confirmado ou, para quem já está em uma conta, liga o login a ela. */
  private async concluir(comprovante: Comprovante, juntar = false): Promise<void> {
    this.aJuntar = null
    const antes = this.guardado
    const pedido = { method: 'POST', body: JSON.stringify({ ...comprovante, ...(juntar && { juntar }) }) }
    if (!antes) return this.abrir(pedido)
    try {
      const { token } = await this.pedir<{ token: string }>('/eu/logins', {
        ...pedido,
        headers: { Authorization: `Bearer ${antes.token}` }
      })
      const trocada = await this.trocarSessao(token)
      if (!trocada.ok) throw new ErroConta(trocada.erro)
    } catch (erro) {
      if (erro instanceof ErroConta && erro.juntar) this.aJuntar = comprovante
      if (erro instanceof ErroConta && erro.sessaoVencida && this.guardado?.token === antes.token) this.sair()
      throw erro
    }
  }

  private async abrir(pedido: RequestInit): Promise<void> {
    this.abrindo = true
    this.opcoes.aoMudar()
    try {
      const { token } = await this.pedir<{ token: string }>('/sessao', pedido)
      let faltamJogos = false
      const novo = await this.buscar(token, () => (faltamJogos = true))
      this.abrindo = false
      this.nivelPronto = false
      await this.guardar(novo)
      if (faltamJogos) this.insistirNosJogos(token)
    } catch (erro) {
      this.abrindo = false
      this.opcoes.aoMudar()
      throw erro
    }
  }

  /** Busca os jogos de novo a cada minuto, até a Steam responder ou a pessoa sair. */
  private insistirNosJogos(token: string): void {
    clearTimeout(this.buscaDosJogos)
    this.buscaDosJogos = setTimeout(async () => {
      if (this.guardado?.token !== token) return
      if ((await this.atualizar()).ok) this.opcoes.aoReceberJogos?.()
      else this.insistirNosJogos(token)
    }, ESPERA_DOS_JOGOS_MS)
    this.buscaDosJogos.unref()
  }

  /** Guarda a sessão nova da mesma conta antes de buscar o perfil, porque a antiga pode não servir mais. */
  private async trocarSessao(token: string): Promise<Resultado> {
    // A pessoa pode ter saído enquanto o servidor respondia.
    if (!this.guardado) return { ok: true }
    await this.guardar({ ...this.guardado, token })
    return this.atualizar()
  }

  cancelar(): void {
    this.cancelarLogin?.()
  }

  sair(): void {
    this.cancelarLogin?.()
    this.guardado = null
    this.aJuntar = null
    this.email = null
    this.nivelPronto = false
    clearTimeout(this.buscaDosJogos)
    this.buscaDosJogos = undefined
    rmSync(this.opcoes.arquivo, { force: true })
    this.opcoes.aoMudar()
  }

  /** Busca de novo o perfil e os jogos. */
  async atualizar(): Promise<Resultado> {
    const token = this.guardado?.token
    if (!token) return { ok: true }
    try {
      const novo = await this.buscar(token)
      // A pessoa pode ter saído enquanto o servidor respondia.
      if (this.guardado?.token === token) {
        // As conquistas são da conta da Steam, que pode ter mudado.
        const mesmaSteam = novo.perfil.steamId === this.guardado.perfil.steamId
        if (!mesmaSteam) this.nivelPronto = false
        await this.guardar({ ...novo, conquistas: mesmaSteam ? this.guardado.conquistas : {} })
      }
      return { ok: true }
    } catch (erro) {
      if (erro instanceof ErroConta && erro.sessaoVencida && this.guardado?.token === token) this.sair()
      return this.falhar(erro)
    }
  }

  /**
   * Conta as conquistas dos jogos que ganharam horas desde a última consulta. Elas aparecem juntas no
   * fim, para o nível não ir subindo na tela.
   */
  async atualizarConquistas(aoProgredir: (feitos: number, total: number) => void = () => {}): Promise<void> {
    if (!this.guardado) return
    const { token, conquistas } = this.guardado
    if (this.buscandoConquistas === token) return
    const pendentes = this.jogos
      .filter((j) => j.minutosJogados > 0 && conquistas[j.appId]?.minutosJogados !== j.minutosJogados)
      .sort((a, b) => b.minutosJogados - a.minutosJogados)
    const headers = { Authorization: `Bearer ${token}` }
    const novas: Guardado['conquistas'] = {}
    let falhou = false
    const consultar = async (parte: JogoDaConta[]): Promise<boolean> => {
      try {
        const recebido = await this.pedir<{ conquistas: Record<string, Conquistas | null> }>(
          `/eu/conquistas?jogos=${parte.map((j) => j.appId).join(',')}`,
          { headers }
        )
        for (const { appId, minutosJogados } of parte) {
          // Quem ficou de fora da resposta é consultado de novo.
          const doJogo = recebido.conquistas[appId]
          if (doJogo !== undefined) {
            novas[appId] = { minutosJogados, feitas: doJogo?.feitas ?? 0, total: doJogo?.total ?? 0 }
          }
        }
        aoProgredir(Object.keys(novas).length, pendentes.length)
      } catch (erro) {
        // O perfil funciona sem as conquistas, então a falha não vira aviso.
        console.error('Conquistas:', erro)
        falhou = true
      }
      // A pessoa pode ter saído enquanto o servidor respondia.
      return !falhou && this.guardado?.token === token
    }
    this.buscandoConquistas = token
    aoProgredir(0, pendentes.length)
    await emParalelo(emPartes(pendentes, JOGOS_POR_PEDIDO), PEDIDOS_JUNTOS, consultar)
    // A Steam às vezes falha em alguns jogos. Sem eles, o nível apareceria menor.
    const semResposta = pendentes.filter(({ appId }) => !novas[appId])
    if (!falhou && this.guardado?.token === token) {
      await emParalelo(emPartes(semResposta, JOGOS_POR_PEDIDO), PEDIDOS_JUNTOS, consultar)
    }
    if (this.buscandoConquistas === token) this.buscandoConquistas = null
    if (this.guardado?.token !== token) return
    if (Object.keys(novas).length > 0) {
      await this.guardar({ ...this.guardado, conquistas: { ...this.guardado.conquistas, ...novas } })
    }
    if (this.nivelPronto || this.guardado?.token !== token) return
    // Só depois de os jogos chegarem à tela com as contagens.
    this.nivelPronto = true
    this.opcoes.aoMudar()
  }

  /** Cada conquista de um jogo, com o ícone no endereço da Steam. Elas não ficam guardadas. */
  async listarConquistas(appId: string): Promise<ResultadoConquistas> {
    const token = this.guardado?.token
    if (!token) return { ok: false, erro: 'Entre na sua conta para ver as conquistas.' }
    try {
      const { conquistas } = await this.pedir<{ conquistas: Omit<ConquistaNaTela, 'raridade'>[] }>(
        `/eu/conquistas/${appId}`,
        { headers: { Authorization: `Bearer ${token}` } }
      )
      return { ok: true, conquistas: conquistas.map((c) => ({ ...c, raridade: null })) }
    } catch (erro) {
      return this.falhar(erro)
    }
  }

  /** Pede algo ao servidor em nome da pessoa. O caminho é o que vem depois de `/eu`. */
  async pedirComSessao<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>> {
    const token = this.guardado?.token
    if (!token) return { ok: false, erro: 'Entre na sua conta primeiro.' }
    try {
      const dados = await this.pedir<T>(`/eu${caminho}`, {
        method: metodo,
        headers: { Authorization: `Bearer ${token}` },
        ...(corpo !== undefined && { body: JSON.stringify(corpo) })
      })
      return { ok: true, dados }
    } catch (erro) {
      if (erro instanceof ErroConta && erro.sessaoVencida && this.guardado?.token === token) this.sair()
      const status = erro instanceof ErroConta ? erro.status : undefined
      return { ...this.falhar(erro), ...(status && { status }) }
    }
  }

  private falhar(erro: unknown): { ok: false; erro: string; juntar?: boolean } {
    if (erro instanceof ErroConta) {
      return { ok: false, erro: erro.message, ...(erro.juntar && { juntar: true }) }
    }
    console.error('Conta:', erro)
    return { ok: false, erro: 'Não foi possível entrar.' }
  }

  /** Com `semJogos`, a falta de resposta da Steam não impede de entrar. */
  private async buscar(token: string, semJogos?: () => void): Promise<Guardado> {
    const headers = { Authorization: `Bearer ${token}` }
    const [perfil, { jogos }] = await Promise.all([
      this.pedir<Perfil>('/eu/perfil', { headers }),
      this.pedir<{ jogos: JogoDaConta[] | null }>('/eu/jogos', { headers }).catch((erro) => {
        if (!semJogos || !(erro instanceof ErroConta) || erro.status !== 502) throw erro
        semJogos()
        return { jogos: [] }
      })
    ])
    return { token, perfil, jogos, conquistas: {} }
  }

  private async pedir<T>(caminho: string, opcoes: RequestInit): Promise<T> {
    let resposta: Response
    let corpo: unknown
    try {
      resposta = await (this.opcoes.buscar ?? fetch)(this.opcoes.servidor + caminho, {
        ...opcoes,
        headers: { ...opcoes.headers, ...(idioma() === 'en' && { 'Kymera-Idioma': 'en' }) },
        signal: AbortSignal.timeout(ESPERA_SERVIDOR_MS)
      })
      corpo = await resposta.json()
    } catch (erro) {
      const semResposta = new ErroConta('O servidor do Kymera não respondeu. Tente de novo em alguns minutos.')
      semResposta.cause = erro
      throw semResposta
    }
    if (resposta.ok) return corpo as T
    const { erro, juntar } = (corpo ?? {}) as { erro?: unknown; juntar?: unknown }
    throw new ErroConta(
      typeof erro === 'string' ? erro : 'O servidor do Kymera falhou.',
      resposta.status === 401,
      juntar === true,
      resposta.status
    )
  }

  /**
   * Recebe o código do login em um endereço que só existe neste computador. Devolve `null` se a
   * pessoa cancelar.
   */
  private async esperarNavegador<T>(
    caminho: string,
    parametros: Record<string, string>,
    aoReceber: (codigo: string) => Promise<T>
  ): Promise<T | null> {
    let local: Server | undefined
    let prazo: NodeJS.Timeout | undefined
    let cancelar: (() => void) | undefined
    try {
      return await new Promise<T | null>((resolver, rejeitar) => {
        cancelar = () => resolver(null)
        this.cancelarLogin = cancelar
        this.opcoes.aoMudar()
        prazo = setTimeout(
          () => rejeitar(new ErroConta('O login demorou demais. Tente de novo.')),
          PRAZO_LOGIN_MS
        )

        let recebido = false
        local = createServer(async (pedido, resposta) => {
          const { pathname, searchParams } = new URL(pedido.url ?? '/', 'http://127.0.0.1')
          const codigo = searchParams.get('codigo')
          const responder = (status: number, texto: string) =>
            resposta
              .writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' })
              .end(PAGINA(traduzirMensagem(texto)))
          if (pathname !== '/' || recebido) return responder(404, 'Nada por aqui.')
          if (searchParams.get('erro') === 'cancelado') {
            responder(200, 'Login cancelado. Você pode fechar esta página.')
            return resolver(null)
          }
          if (!codigo) return responder(404, 'Nada por aqui.')
          recebido = true
          try {
            const valor = await aoReceber(codigo)
            responder(200, 'Tudo certo. Você já pode voltar ao Kymera.')
            resolver(valor)
          } catch (erro) {
            const juntar = erro instanceof ErroConta && erro.juntar
            responder(
              juntar ? 200 : 400,
              juntar ? 'Falta um passo. Volte ao Kymera.' : 'O login não funcionou. Volte ao Kymera e tente de novo.'
            )
            rejeitar(erro)
          }
        })
        local.on('error', rejeitar)
        local.listen(0, '127.0.0.1', () => {
          const porta = String((local!.address() as AddressInfo).port)
          this.opcoes
            .abrirNavegador(`${this.opcoes.servidor}${caminho}?${new URLSearchParams({ ...parametros, porta })}`)
            .catch(() => rejeitar(new ErroConta('Não foi possível abrir o navegador.')))
        })
      })
    } finally {
      clearTimeout(prazo)
      local?.close()
      // Um login novo pode já ter começado.
      if (this.cancelarLogin === cancelar) this.cancelarLogin = null
      this.opcoes.aoMudar()
    }
  }

  private async ler(): Promise<Guardado | null> {
    const { arquivo, cofre } = this.opcoes
    if (!existsSync(arquivo)) return null
    try {
      // As primeiras versões com conta não guardavam conquistas.
      const { token, perfil, jogos, conquistas = {} } = JSON.parse(
        readFileSync(arquivo, 'utf8')
      ) as Guardado
      if (typeof perfil.nome !== 'string' || (jogos !== null && !Array.isArray(jogos))) {
        throw new Error('formato inesperado')
      }
      return { token: await cofre.decifrar(token), perfil, jogos, conquistas }
    } catch (erro) {
      // Sem a sessão, basta entrar de novo.
      console.error('Não foi possível ler a conta:', erro)
      return null
    }
  }

  private async guardar(novo: Guardado): Promise<void> {
    const { arquivo, cofre, aoMudar } = this.opcoes
    this.guardado = novo
    aoMudar()
    try {
      const dados = { versao: 1, ...novo, token: await cofre.cifrar(novo.token) }
      // A pessoa pode ter saído enquanto o cofre respondia.
      if (this.guardado !== novo) return
      mkdirSync(dirname(arquivo), { recursive: true })
      const temporario = `${arquivo}.tmp`
      writeFileSync(temporario, JSON.stringify(dados), { mode: 0o600 })
      renameSync(temporario, arquivo)
    } catch (erro) {
      console.error('Não foi possível salvar a conta:', erro)
    }
  }
}
