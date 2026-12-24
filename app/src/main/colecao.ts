import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { ConquistaFeita, ResultadoConquistas } from '../compartilhado/api'
import { emParalelo } from '../compartilhado/paralelo'

const JOGOS_JUNTOS = 6
const JOGOS_POR_AVISO = 10
/** Com tantas falhas seguidas, o servidor ou a Steam está fora do ar, e a busca fica para depois. */
const FALHAS_SEGUIDAS = 3

interface DoJogo {
  /** Quantas conquistas a pessoa tinha na consulta. Se mudar, há novas. */
  feitas: number
  lista: Omit<ConquistaFeita, 'jogo'>[]
}

export interface JogoComConquistas {
  appId: string
  feitas: number
}

interface Opcoes {
  arquivo: string
  listar(appId: string): Promise<ResultadoConquistas>
  /** Porcentagem de jogadores que têm cada conquista, pelo nome. */
  raridades(appId: string): Promise<Map<string, number>>
  aoMudar(): void
}

/** Todas as conquistas feitas pela pessoa, guardadas neste computador. */
export class Colecao {
  private jogos: Record<string, DoJogo>
  /** Troca a cada saída, para uma busca antiga não gravar na conta seguinte. */
  private sessao = {}
  private buscando: object | null = null

  constructor(private readonly opcoes: Opcoes) {
    this.jogos = this.ler()
  }

  doJogo(appId: string): DoJogo['lista'] {
    return this.jogos[appId]?.lista ?? []
  }

  /** Busca, alguns jogos por vez, os que têm conquistas novas. */
  async sincronizar(
    jogos: JogoComConquistas[],
    aoProgredir: (feitos: number, total: number) => void = () => {}
  ): Promise<void> {
    const { sessao } = this
    if (this.buscando === sessao) return
    this.buscando = sessao
    const faltam = jogos.filter(({ appId, feitas }) => feitas > 0 && this.jogos[appId]?.feitas !== feitas)
    let feitos = 0
    let falhas = 0
    let novos = 0
    let semRaridade = 0
    aoProgredir(feitos, faltam.length)
    try {
      await emParalelo(faltam, JOGOS_JUNTOS, async ({ appId, feitas }) => {
        const [resultado, raridades] = await Promise.all([
          this.opcoes.listar(appId),
          semRaridade < FALHAS_SEGUIDAS ? this.opcoes.raridades(appId).catch(() => null) : null
        ])
        if (this.sessao !== sessao) return false
        // Cada falha pode ser uma espera longa, então os outros jogos seguem sem a raridade.
        semRaridade = raridades ? 0 : semRaridade + 1
        aoProgredir(++feitos, faltam.length)
        if (!resultado.ok) return ++falhas < FALHAS_SEGUIDAS
        falhas = 0
        const lista = resultado.conquistas.flatMap(({ nome, descricao, icone, feita, feitaEm }) =>
          feita && nome !== null
            ? [{ nome, descricao, icone, feitaEm, raridade: raridades?.get(nome) ?? null }]
            : []
        )
        // Sem a raridade, o jogo é consultado de novo na próxima vez.
        this.jogos = { ...this.jogos, [appId]: { feitas: raridades ? feitas : -1, lista } }
        // O primeiro aparece logo, para a tela não ficar vazia.
        if (++novos === 1 || novos % JOGOS_POR_AVISO === 0) this.guardar()
        return true
      })
      if (this.sessao === sessao && novos % JOGOS_POR_AVISO !== 0) this.guardar()
    } finally {
      if (this.buscando === sessao) this.buscando = null
    }
  }

  apagar(): void {
    this.sessao = {}
    this.jogos = {}
    rmSync(this.opcoes.arquivo, { force: true })
    this.opcoes.aoMudar()
  }

  private ler(): Record<string, DoJogo> {
    try {
      const { jogos } = JSON.parse(readFileSync(this.opcoes.arquivo, 'utf8'))
      const validos = Object.values(jogos as Record<string, DoJogo>).every((j) => Array.isArray(j.lista))
      if (!validos) throw new Error('formato inesperado')
      return jogos
    } catch (erro) {
      // É só uma cópia do que está na Steam: se estiver ruim, é buscada de novo.
      if ((erro as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Coleção ilegível:', erro)
      return {}
    }
  }

  private guardar(): void {
    const { arquivo, aoMudar } = this.opcoes
    try {
      mkdirSync(dirname(arquivo), { recursive: true })
      writeFileSync(`${arquivo}.tmp`, JSON.stringify({ versao: 1, jogos: this.jogos }))
      renameSync(`${arquivo}.tmp`, arquivo)
    } catch (erro) {
      console.error('Não foi possível salvar as conquistas:', erro)
    }
    aoMudar()
  }
}
