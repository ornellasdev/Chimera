import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { ComoAbrir, Jogo, Resultado } from '../compartilhado/api'
import { ID_DE_LOJA } from '../compartilhado/progresso'

const TAMANHO_MAXIMO_NOME = 120
const OK: Resultado = { ok: true }
const falha = (erro: string): Resultado => ({ ok: false, erro })

function ehJogo(v: unknown): v is Jogo {
  if (typeof v !== 'object' || v === null) return false
  const j = v as Record<string, unknown>
  return (
    typeof j.id === 'string' &&
    typeof j.nome === 'string' &&
    typeof j.executavel === 'string' &&
    (j.tipo === undefined || j.tipo === 'recomp' || (j.tipo === 'emulador' && typeof j.emulador === 'string')) &&
    (j.nucleo === undefined || typeof j.nucleo === 'string') &&
    typeof j.segundosJogados === 'number' &&
    Number.isFinite(j.segundosJogados) &&
    (j.ultimaVez === null || typeof j.ultimaVez === 'string') &&
    typeof j.adicionadoEm === 'string'
  )
}

/** O que a pessoa escolheu sobre a Steam. Os jogos em si são lidos da Steam a cada vez. */
export interface EscolhasSteam {
  ativa: boolean
  ocultos: string[]
  /** Última vez que cada jogo foi aberto pelo Kymera, em ISO 8601. */
  abertos: Record<string, string>
}

export interface Uso {
  segundosJogados: number
  ultimaVez: string
}

/** Escolhas e horas dos jogos da Epic, da GOG e do Battle.net. Os jogos em si são lidos das lojas a cada vez. */
export interface EscolhasLojas {
  ativa: boolean
  /** Ids no formato `epic:…`, `gog:…` ou `battlenet:…`, como nas horas. */
  ocultos: string[]
  uso: Record<string, Uso>
}

interface Estado {
  jogos: Jogo[]
  steam: EscolhasSteam
  lojas: EscolhasLojas
  /** Ids dos jogos favoritos, de qualquer origem. */
  favoritos: string[]
}

const ESTADO_INICIAL: Estado = {
  jogos: [],
  steam: { ativa: false, ocultos: [], abertos: {} },
  lojas: { ativa: false, ocultos: [], uso: {} },
  favoritos: []
}

function lerEscolhasSteam(v: unknown): EscolhasSteam {
  if (v === undefined) return ESTADO_INICIAL.steam
  const s = v as Partial<EscolhasSteam> | null
  const validas =
    typeof s === 'object' &&
    s !== null &&
    typeof s.ativa === 'boolean' &&
    Array.isArray(s.ocultos) &&
    s.ocultos.every((o) => typeof o === 'string') &&
    typeof s.abertos === 'object' &&
    s.abertos !== null &&
    Object.values(s.abertos).every((d) => typeof d === 'string')
  if (!validas) throw new Error('formato inesperado')
  return s as EscolhasSteam
}

function lerEscolhasLojas(v: unknown): EscolhasLojas {
  if (v === undefined) return ESTADO_INICIAL.lojas
  const l = v as Partial<EscolhasLojas> | null
  const validas =
    typeof l === 'object' &&
    l !== null &&
    typeof l.ativa === 'boolean' &&
    Array.isArray(l.ocultos) &&
    l.ocultos.every((o) => typeof o === 'string') &&
    typeof l.uso === 'object' &&
    l.uso !== null &&
    Object.values(l.uso).every(
      (u) => Number.isFinite(u?.segundosJogados) && typeof u.ultimaVez === 'string'
    )
  if (!validas) throw new Error('formato inesperado')
  return l as EscolhasLojas
}

function lerFavoritos(v: unknown): string[] {
  if (v === undefined) return ESTADO_INICIAL.favoritos
  if (!Array.isArray(v) || !v.every((id) => typeof id === 'string')) throw new Error('formato inesperado')
  return v
}

/** Lista de jogos guardada em um arquivo JSON neste computador. */
export class Biblioteca {
  private estado: Estado

  constructor(private arquivo: string) {
    this.estado = this.ler()
  }

  /** Troca para a biblioteca guardada em outro arquivo. */
  usar(arquivo: string): void {
    if (arquivo === this.arquivo) return
    this.arquivo = arquivo
    this.estado = this.ler()
  }

  private get jogos(): Jogo[] {
    return this.estado.jogos
  }

  get steam(): Readonly<EscolhasSteam> {
    return this.estado.steam
  }

  /** Liga a importação e volta a mostrar o que estava oculto. */
  ativarSteam(): Resultado {
    return this.gravar({ steam: { ...this.steam, ativa: true, ocultos: [] } })
  }

  ocultarSteam(appId: string): Resultado {
    return this.gravar({ steam: { ...this.steam, ocultos: [...this.steam.ocultos, appId] } })
  }

  registrarAberturaSteam(appId: string, quando: Date): Resultado {
    const abertos = { ...this.steam.abertos, [appId]: quando.toISOString() }
    return this.gravar({ steam: { ...this.steam, abertos } })
  }

  get lojas(): Readonly<EscolhasLojas> {
    return this.estado.lojas
  }

  /** Liga a importação das lojas e volta a mostrar o que estava oculto. */
  ativarLojas(): Resultado {
    return this.gravar({ lojas: { ...this.lojas, ativa: true, ocultos: [] } })
  }

  ocultarDaLoja(id: string): Resultado {
    return this.gravar({ lojas: { ...this.lojas, ocultos: [...this.lojas.ocultos, id] } })
  }

  get favoritos(): readonly string[] {
    return this.estado.favoritos
  }

  favoritar(id: string, favorito: boolean): Resultado {
    const outros = this.favoritos.filter((f) => f !== id)
    return this.gravar({ favoritos: favorito ? [...outros, id] : outros })
  }

  listar(): Jogo[] {
    return this.jogos.map((j) => ({ ...j }))
  }

  buscar(id: string): Jogo | undefined {
    return this.jogos.find((j) => j.id === id)
  }

  adicionar(nome: string, executavel: string, como?: ComoAbrir): Resultado {
    const limpo = nome.trim()
    if (!limpo) return falha('Dê um nome ao jogo.')
    if (limpo.length > TAMANHO_MAXIMO_NOME) return falha('Esse nome é longo demais.')
    const repetido = this.jogos.find((j) => j.executavel === executavel)
    if (repetido) return falha(`Esse arquivo já está na biblioteca como "${repetido.nome}".`)

    const novo: Jogo = {
      id: randomUUID(),
      nome: limpo,
      executavel,
      ...como,
      segundosJogados: 0,
      ultimaVez: null,
      adicionadoEm: new Date().toISOString()
    }
    return this.gravar({ jogos: [...this.jogos, novo] })
  }

  renomear(id: string, nome: string): Resultado {
    const limpo = nome.trim()
    if (!limpo) return falha('Dê um nome ao jogo.')
    if (limpo.length > TAMANHO_MAXIMO_NOME) return falha('Esse nome é longo demais.')
    return this.alterar(id, () => ({ nome: limpo }))
  }

  remover(id: string): Resultado {
    if (!this.buscar(id)) return falha('Esse jogo não está mais na biblioteca.')
    return this.gravar({
      jogos: this.jogos.filter((j) => j.id !== id),
      favoritos: this.favoritos.filter((f) => f !== id)
    })
  }

  registrarTempo(id: string, segundos: number, quando: Date): Resultado {
    if (ID_DE_LOJA.test(id)) {
      const segundosJogados = (this.lojas.uso[id]?.segundosJogados ?? 0) + Math.max(0, segundos)
      const uso = { ...this.lojas.uso, [id]: { segundosJogados, ultimaVez: quando.toISOString() } }
      return this.gravar({ lojas: { ...this.lojas, uso } })
    }
    return this.alterar(id, (j) => ({
      segundosJogados: j.segundosJogados + Math.max(0, segundos),
      ultimaVez: quando.toISOString()
    }))
  }

  private alterar(id: string, mudar: (jogo: Jogo) => Partial<Jogo>): Resultado {
    if (!this.buscar(id)) return falha('Esse jogo não está mais na biblioteca.')
    return this.gravar({
      jogos: this.jogos.map((j) => (j.id === id ? { ...j, ...mudar(j) } : j))
    })
  }

  private ler(): Estado {
    if (!existsSync(this.arquivo)) return ESTADO_INICIAL
    try {
      const dados: unknown = JSON.parse(readFileSync(this.arquivo, 'utf8'))
      const { jogos, steam, lojas, favoritos } = (dados ?? {}) as Record<string, unknown>
      if (!Array.isArray(jogos) || !jogos.every(ehJogo)) throw new Error('formato inesperado')
      return {
        jogos,
        steam: lerEscolhasSteam(steam),
        lojas: lerEscolhasLojas(lojas),
        favoritos: lerFavoritos(favoritos)
      }
    } catch (erro) {
      // Guarda o arquivo com problema em vez de apagá-lo na próxima gravação.
      const copia = `${this.arquivo}.com-erro-${Date.now()}`
      console.error(`Biblioteca ilegível, guardada em ${copia}:`, erro)
      renameSync(this.arquivo, copia)
      return ESTADO_INICIAL
    }
  }

  /** Grava em um arquivo temporário e troca, para uma queda não corromper a biblioteca. */
  private gravar(mudanca: Partial<Estado>): Resultado {
    const estado = { ...this.estado, ...mudanca }
    try {
      mkdirSync(dirname(this.arquivo), { recursive: true })
      const temporario = `${this.arquivo}.tmp`
      writeFileSync(temporario, JSON.stringify({ versao: 5, ...estado }, null, 2))
      renameSync(temporario, this.arquivo)
    } catch (erro) {
      console.error('Não foi possível gravar a biblioteca:', erro)
      return falha('Não foi possível salvar a biblioteca neste computador.')
    }
    this.estado = estado
    return OK
  }
}
