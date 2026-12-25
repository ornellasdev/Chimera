import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { ConquistaFeita, ConquistaNaTela } from '../compartilhado/api'
import {
  conquistasNaTela,
  DIAS_GUARDADOS,
  type DoSave,
  feitasNaTela,
  ficouLonge,
  lerProgresso,
  porAnotar,
  somar,
  type OrigemDoProgresso,
  type ProgressoDoComputador,
  type Registro,
  type Total
} from '../compartilhado/progresso'
import type { ConquistaNaLoja } from './loja-steam'
import type { Drive } from './saves/drive'
import { simplificar } from './saves/lugares'

/** Jogo da biblioteca deste computador, com o que ela já contou. */
export interface JogoContado {
  id: string
  origem: OrigemDoProgresso
  nome: string
  segundosJogados: number
  ultimaVez: string | null
}

interface Opcoes {
  arquivo: string
  /** Jogos que estão na biblioteca agora e que têm as conquistas do Kymera. */
  jogos(): JogoContado[]
  /** Falso se a pessoa removeu ou ocultou o jogo. Um jogo desinstalado da loja continua nela. */
  naBiblioteca(id: string): boolean
  /** Usa o Drive da pessoa, na vez dele. Não faz nada se ele estiver desligado. */
  comDrive(fazer: (drive: Drive) => Promise<void>): Promise<unknown>
  aoMudar(): void
  aoDesbloquear(conquista: string, jogo: string): void
}

interface Dados extends ProgressoDoComputador {
  /** O que os outros computadores guardaram no Drive, para valer também sem internet. */
  deFora: ProgressoDoComputador[]
}

const DA_LOJA = /^(epic|gog):/
const chaveDe = ({ id, nome }: JogoContado) => (DA_LOJA.test(id) ? id : `nome:${simplificar(nome) || id}`)
const diaLocal = (quando: Date) => quando.toLocaleDateString('sv-SE')

function lerDados(arquivo: string): Dados {
  const novos: Dados = { computador: randomUUID(), jogos: [], deFora: [] }
  if (!existsSync(arquivo)) return novos
  try {
    const lidos = JSON.parse(readFileSync(arquivo, 'utf8')) as Partial<Dados>
    const daqui = lerProgresso(lidos)
    if (!daqui) throw new Error('formato inesperado')
    return { ...daqui, deFora: (lidos.deFora ?? []).map(lerProgresso).filter((p) => p !== null) }
  } catch (erro) {
    const copia = `${arquivo}.com-erro-${Date.now()}`
    console.error(`Progresso ilegível, guardado em ${copia}:`, erro)
    renameSync(arquivo, copia)
    return novos
  }
}

/** Conquistas e tempo dos jogos de fora da Steam, somando os computadores da pessoa. Nada do jogo é lido. */
export class Progresso {
  private arquivo: string
  private dados: Dados

  constructor(private readonly opcoes: Opcoes) {
    this.arquivo = opcoes.arquivo
    this.dados = lerDados(this.arquivo)
    this.acertar()
  }

  /** Troca para o progresso de outra conta. A biblioteca dela já precisa estar aberta. */
  usar(arquivo: string): void {
    if (arquivo === this.arquivo) return
    this.arquivo = arquivo
    this.dados = lerDados(arquivo)
    this.acertar()
    this.opcoes.aoMudar()
  }

  /** O que a pessoa já fez em um jogo da biblioteca. */
  total(id: string): Total | null {
    const registro = this.dados.jogos.find((r) => r.jogo === id)
    return registro ? somar([registro, ...this.outros(registro)]) : null
  }

  conquistas(id: string): ConquistaNaTela[] {
    return conquistasNaTela(this.total(id))
  }

  /** As conquistas feitas em todos os jogos da biblioteca, mesmo antes de as lojas responderem. */
  colecao(): ConquistaFeita[] {
    return this.dados.jogos.filter((r) => !r.removido).flatMap((r) => feitasNaTela(r.jogo, this.total(r.jogo)))
  }

  /** A biblioteca acabou de contar mais tempo em um jogo. */
  registrar(id: string, quando: Date): void {
    const jogo = this.opcoes.jogos().find((j) => j.id === id)
    if (!jogo) return
    const registro = this.registroDe(jogo)
    // Sem o que os outros computadores contam, uma volta poderia ser só a troca de computador.
    const voltou = ficouLonge(this.total(id)?.ultimaVez ?? null, quando)
    const jogou = jogo.segundosJogados > registro.segundos
    this.copiar(jogo, registro)
    const hoje = diaLocal(quando)
    if (jogou && !registro.dias.includes(hoje)) registro.dias = [...registro.dias, hoje].slice(-DIAS_GUARDADOS)
    const novas = porAnotar(this.total(id)!, voltou)
    for (const { id: conquista } of novas) registro.feitas[conquista] = quando.toISOString()
    this.gravar()
    for (const { nome } of novas) this.opcoes.aoDesbloquear(nome, jogo.nome)
    if (novas.length > 0) this.opcoes.aoMudar()
  }

  /**
   * O save provou estas conquistas da Steam. Uma vez feita, a conquista fica, mesmo que a pessoa apague o save. Na
   * primeira leitura elas entram sem aviso e sem data, porque podem ser antigas.
   */
  receberDoSave(id: string, appId: string, publicadas: ConquistaNaLoja[], provadas: Set<string>, quando: Date): void {
    const registro = this.dados.jogos.find((r) => r.jogo === id)
    if (!registro) return
    const antes = this.total(id)?.doSave
    const guardado = registro.doSave?.appId === appId ? registro.doSave : null
    const novas = publicadas.filter((c) => provadas.has(c.id) && !(c.id in (guardado?.feitas ?? {})))
    if (guardado?.total === publicadas.length && novas.length === 0) return
    const feitas: DoSave['feitas'] = { ...guardado?.feitas }
    for (const { id: conquista, nome, descricao, icone, raridade } of novas) {
      feitas[conquista] = { nome, descricao, icone, raridade, feitaEm: guardado ? quando.toISOString() : null }
    }
    registro.doSave = { appId, total: publicadas.length, feitas }
    this.gravar()
    // Em outro computador, a pessoa já foi avisada.
    if (guardado) for (const c of novas) if (!(c.id in (antes?.feitas ?? {}))) this.opcoes.aoDesbloquear(c.nome, registro.nome)
    this.opcoes.aoMudar()
  }

  /**
   * Acerta o progresso com a biblioteca, que pode ter ganhado, perdido ou renomeado jogos. O que a
   * pessoa já tinha feito entra sem aviso e sem data.
   */
  conferir(): void {
    if (this.acertar()) this.opcoes.aoMudar()
  }

  private acertar(): boolean {
    const antes = JSON.stringify(this.dados)
    for (const jogo of this.opcoes.jogos()) this.copiar(jogo, this.registroDe(jogo))
    for (const registro of this.dados.jogos) {
      if (this.opcoes.naBiblioteca(registro.jogo)) delete registro.removido
      else registro.removido = true
    }
    for (const registro of this.dados.jogos) {
      if (registro.removido) continue
      for (const { id } of porAnotar(this.total(registro.jogo)!)) registro.feitas[id] = null
    }
    if (JSON.stringify(this.dados) === antes) return false
    this.gravar()
    return true
  }

  /** Manda o progresso daqui para o Drive e traz o dos outros computadores. */
  async sincronizar(): Promise<void> {
    const { dados, arquivo } = this
    await this.opcoes.comDrive(async (drive) => {
      // A pessoa pode ter trocado de conta enquanto isto esperava a vez.
      if (dados !== this.dados) return
      const guardados = await drive.lerProgressos()
      const deFora = guardados.flatMap(({ progresso }) =>
        progresso && progresso.computador !== dados.computador ? [progresso] : []
      )
      if (dados !== this.dados || arquivo !== this.arquivo) return
      if (JSON.stringify(deFora) !== JSON.stringify(dados.deFora)) {
        dados.deFora = deFora
        this.acertar()
        this.gravar()
        this.opcoes.aoMudar()
      }
      const daqui: ProgressoDoComputador = { computador: dados.computador, jogos: dados.jogos }
      const guardado = guardados.find((g) => g.computador === dados.computador)
      if (JSON.stringify(guardado?.progresso) === JSON.stringify(daqui)) return
      if (guardado || daqui.jogos.length > 0) await drive.gravarProgresso(guardado?.id ?? null, daqui)
    })
  }

  /**
   * Registros do mesmo jogo em outros computadores, ou de quando ele estava na biblioteca antes. Se o
   * jogo aparece duas vezes na biblioteca, só o primeiro os soma, para as horas não contarem em dobro.
   */
  private outros(registro: Registro): Registro[] {
    const { jogos, deFora } = this.dados
    const mesmo = (r: Registro) => r.chave === registro.chave
    if (jogos.find((r) => mesmo(r) && !r.removido) !== registro) return []
    return [
      ...jogos.filter((r) => mesmo(r) && r.removido),
      ...deFora.flatMap((c) => c.jogos).filter(mesmo)
    ]
  }

  private registroDe(jogo: JogoContado): Registro {
    const guardado = this.dados.jogos.find((r) => r.jogo === jogo.id)
    if (guardado) return guardado
    const { id, nome, origem, segundosJogados: segundos, ultimaVez } = jogo
    const dias = ultimaVez && segundos > 0 ? [diaLocal(new Date(ultimaVez))] : []
    const novo: Registro = { jogo: id, chave: chaveDe(jogo), nome, origem, segundos, ultimaVez, dias, feitas: {} }
    this.dados.jogos.push(novo)
    return novo
  }

  private copiar(jogo: JogoContado, registro: Registro): void {
    const { nome, origem, segundosJogados: segundos, ultimaVez } = jogo
    Object.assign(registro, { chave: chaveDe(jogo), nome, origem, segundos, ultimaVez })
  }

  private gravar(): void {
    try {
      mkdirSync(dirname(this.arquivo), { recursive: true })
      const temporario = `${this.arquivo}.tmp`
      writeFileSync(temporario, JSON.stringify(this.dados))
      renameSync(temporario, this.arquivo)
    } catch (erro) {
      console.error('Não foi possível gravar o progresso:', erro)
    }
  }
}
