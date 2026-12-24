import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { dirname } from 'node:path'
import type { ConquistaNaTela, Conquistas, ContaNaTela, Resultado, ResultadoConquistas } from '../compartilhado/api'

const PRAZO_LOGIN_MS = 10 * 60_000
const ESPERA_SERVIDOR_MS = 40_000
/** O máximo de jogos que o servidor aceita por pedido de conquistas. */
const JOGOS_POR_PEDIDO = 20

export interface JogoDaConta {
  appId: string
  nome: string
  minutosJogados: number
  ultimaVez: string | null
}

interface Perfil {
  steamId: string
  nome: string
  avatar: string | null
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
  aoMudar(): void
}

export type Resposta<T> = { ok: true; dados: T } | { ok: false; erro: string }

class ErroConta extends Error {
  constructor(
    mensagem: string,
    readonly sessaoVencida = false
  ) {
    super(mensagem)
  }
}

const PAGINA = (texto: string) =>
  `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Kymera</title>` +
  `<body style="background:#0c0e13;color:#f3f5f7;font:20px system-ui;display:grid;place-items:center;height:90vh">` +
  `<p>${texto}</p></body></html>`

/** Conta da Steam ligada ao Kymera, com o último perfil e os últimos jogos recebidos. */
export class Conta {
  private guardado: Guardado | null = null
  private cancelarLogin: (() => void) | null = null
  /** Sessão que está buscando conquistas agora. */
  private buscandoConquistas: string | null = null

  constructor(private readonly opcoes: Opcoes) {}

  /** Traz a conta salva na última vez. */
  async carregar(): Promise<void> {
    this.guardado = await this.ler()
    if (this.guardado) this.opcoes.aoMudar()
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

  get conectada(): boolean {
    return this.guardado !== null
  }

  naTela(): ContaNaTela {
    return {
      disponivel: this.opcoes.servidor !== '',
      entrando: this.cancelarLogin !== null,
      nome: this.guardado?.perfil.nome ?? null,
      temAvatar: this.avatar !== null,
      jogosPrivados: this.guardado?.jogos === null
    }
  }

  /** Abre a Steam no navegador e espera a pessoa entrar. */
  async entrar(): Promise<Resultado> {
    if (!this.opcoes.servidor) return { ok: false, erro: 'O login ainda não está disponível.' }
    this.cancelarLogin?.()

    const verificador = randomBytes(32).toString('base64url')
    const desafio = createHash('sha256').update(verificador).digest('base64url')
    try {
      const guardado = await this.esperarNavegador(desafio, async (codigo) => {
        const { token } = await this.pedir<{ token: string }>('/sessao', {
          method: 'POST',
          body: JSON.stringify({ codigo, verificador })
        })
        return this.buscar(token)
      })
      // Sem navegador esperando: a pessoa cancelou.
      if (guardado) await this.guardar(guardado)
      return { ok: true }
    } catch (erro) {
      return this.falhar(erro)
    }
  }

  cancelar(): void {
    this.cancelarLogin?.()
  }

  sair(): void {
    this.guardado = null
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
        await this.guardar({ ...novo, conquistas: this.guardado.conquistas })
      }
      return { ok: true }
    } catch (erro) {
      if (erro instanceof ErroConta && erro.sessaoVencida && this.guardado?.token === token) this.sair()
      return this.falhar(erro)
    }
  }

  /** Busca, aos poucos, as conquistas dos jogos que ganharam horas desde a última consulta. */
  async atualizarConquistas(): Promise<void> {
    if (!this.guardado) return
    const { token, conquistas } = this.guardado
    if (this.buscandoConquistas === token) return
    const pendentes = this.jogos
      .filter((j) => j.minutosJogados > 0 && conquistas[j.appId]?.minutosJogados !== j.minutosJogados)
      .sort((a, b) => b.minutosJogados - a.minutosJogados)
    const headers = { Authorization: `Bearer ${token}` }
    this.buscandoConquistas = token
    try {
      for (let i = 0; i < pendentes.length; i += JOGOS_POR_PEDIDO) {
        const parte = pendentes.slice(i, i + JOGOS_POR_PEDIDO)
        const lista = parte.map((j) => j.appId).join(',')
        const recebido = await this.pedir<{ conquistas: Record<string, Conquistas | null> }>(
          `/eu/conquistas?jogos=${lista}`,
          { headers }
        )
        // A pessoa pode ter saído enquanto o servidor respondia.
        if (this.guardado?.token !== token) return
        const novas = { ...this.guardado.conquistas }
        for (const { appId, minutosJogados } of parte) {
          // Quem ficou de fora da resposta é consultado de novo na próxima vez.
          const doJogo = recebido.conquistas[appId]
          if (doJogo !== undefined) {
            novas[appId] = { minutosJogados, feitas: doJogo?.feitas ?? 0, total: doJogo?.total ?? 0 }
          }
        }
        await this.guardar({ ...this.guardado, conquistas: novas })
      }
    } catch (erro) {
      // O perfil funciona sem as conquistas, então a falha não vira aviso.
      console.error('Conquistas:', erro)
    } finally {
      if (this.buscandoConquistas === token) this.buscandoConquistas = null
    }
  }

  /** Cada conquista de um jogo, com o ícone no endereço da Steam. Elas não ficam guardadas. */
  async listarConquistas(appId: string): Promise<ResultadoConquistas> {
    const token = this.guardado?.token
    if (!token) return { ok: false, erro: 'Entre com a Steam para ver as conquistas.' }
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
    if (!token) return { ok: false, erro: 'Entre com a Steam para ter amigos.' }
    try {
      const dados = await this.pedir<T>(`/eu${caminho}`, {
        method: metodo,
        headers: { Authorization: `Bearer ${token}` },
        ...(corpo !== undefined && { body: JSON.stringify(corpo) })
      })
      return { ok: true, dados }
    } catch (erro) {
      if (erro instanceof ErroConta && erro.sessaoVencida && this.guardado?.token === token) this.sair()
      return this.falhar(erro)
    }
  }

  private falhar(erro: unknown): { ok: false; erro: string } {
    if (erro instanceof ErroConta) return { ok: false, erro: erro.message }
    console.error('Conta:', erro)
    return { ok: false, erro: 'Não foi possível entrar com a Steam.' }
  }

  private async buscar(token: string): Promise<Guardado> {
    const headers = { Authorization: `Bearer ${token}` }
    const [perfil, { jogos }] = await Promise.all([
      this.pedir<Perfil>('/eu/perfil', { headers }),
      this.pedir<{ jogos: JogoDaConta[] | null }>('/eu/jogos', { headers })
    ])
    return { token, perfil, jogos, conquistas: {} }
  }

  private async pedir<T>(caminho: string, opcoes: RequestInit): Promise<T> {
    let resposta: Response
    let corpo: unknown
    try {
      resposta = await fetch(this.opcoes.servidor + caminho, {
        ...opcoes,
        signal: AbortSignal.timeout(ESPERA_SERVIDOR_MS)
      })
      corpo = await resposta.json()
    } catch {
      throw new ErroConta('O servidor do Kymera não respondeu. Tente de novo em alguns minutos.')
    }
    if (resposta.ok) return corpo as T
    const erro = (corpo as { erro?: unknown } | null)?.erro
    throw new ErroConta(
      typeof erro === 'string' ? erro : 'O servidor do Kymera falhou.',
      resposta.status === 401
    )
  }

  /**
   * Recebe o código do login em um endereço que só existe neste computador. Devolve `null` se a
   * pessoa cancelar.
   */
  private async esperarNavegador<T>(
    desafio: string,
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
              .end(PAGINA(texto))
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
            responder(400, 'O login não funcionou. Volte ao Kymera e tente de novo.')
            rejeitar(erro)
          }
        })
        local.on('error', rejeitar)
        local.listen(0, '127.0.0.1', () => {
          const endereco = new URL(`${this.opcoes.servidor}/entrar`)
          endereco.searchParams.set('porta', String((local!.address() as AddressInfo).port))
          endereco.searchParams.set('desafio', desafio)
          this.opcoes
            .abrirNavegador(endereco.href)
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
