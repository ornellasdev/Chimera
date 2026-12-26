import type { ConquistaFeita, ConquistaNaTela, ConquistaPublicada, Conquistas, JogoNaTela } from './api'
import { t } from './idioma'

/** O id dos jogos lidos das lojas. O dos adicionados à mão não tem prefixo. */
export const ID_DE_LOJA = /^(epic|gog|battlenet):/

/** Origens com as conquistas do Kymera. As da Steam e dos emuladores têm as próprias. */
export const ORIGENS_DO_PROGRESSO = ['manual', 'epic', 'gog', 'battlenet'] as const
export type OrigemDoProgresso = (typeof ORIGENS_DO_PROGRESSO)[number]
export const temProgresso = (origem: JogoNaTela['origem']): origem is OrigemDoProgresso =>
  ORIGENS_DO_PROGRESSO.some((o) => o === origem)

/** Conquistas da Steam que o save do jogo provou. */
export interface DoSave {
  appId: string
  /** Quantas o jogo tinha na Steam na última consulta. */
  total: number
  /** Pelo nome interno. A data falta nas que a pessoa já tinha quando o Kymera leu o save pela primeira vez. */
  feitas: Record<string, ConquistaPublicada & { feitaEm: string | null }>
}

/** O que um computador sabe sobre um jogo. */
export interface Registro {
  /** Id na biblioteca do computador. */
  jogo: string
  /** Igual para o mesmo jogo em todos os computadores. */
  chave: string
  nome: string
  origem: OrigemDoProgresso
  segundos: number
  ultimaVez: string | null
  /** Dias em que a pessoa jogou, como AAAA-MM-DD, no fuso dela. */
  dias: string[]
  /** Data de cada conquista, ou `null` se o Kymera não viu a hora em que ela foi feita. */
  feitas: Record<string, string | null>
  /** Só nos jogos em que o Kymera sabe ler o save. */
  doSave?: DoSave
  /** O jogo saiu da biblioteca. O progresso fica, para o caso de ele voltar. */
  removido?: boolean
}

export interface ProgressoDoComputador {
  computador: string
  jogos: Registro[]
}

/** O progresso em um jogo, somando os computadores da pessoa. */
export type Total = Omit<Registro, 'jogo' | 'removido'>

const DIAS_DE_VOLTA = 30
/** O bastante para as conquistas, sem o arquivo crescer para sempre. */
export const DIAS_GUARDADOS = 400

interface Conquista {
  id: string
  nome: string
  descricao: string
  /** Falta na que depende da volta ao jogo. */
  meta?: { de: 'horas' | 'dias'; valor: number }
}

const VOLTA = 'volta'
/** Uma função, porque o idioma só é conhecido depois de o aplicativo começar. */
const conquistasDoKymera = (): Conquista[] => [
  { id: 'horas-1', nome: t('Primeiros passos'), descricao: t('Jogue por 1 hora.'), meta: { de: 'horas', valor: 1 } },
  { id: 'horas-5', nome: t('Pegando o jeito'), descricao: t('Jogue por 5 horas.'), meta: { de: 'horas', valor: 5 } },
  { id: 'horas-10', nome: t('Já é de casa'), descricao: t('Jogue por 10 horas.'), meta: { de: 'horas', valor: 10 } },
  { id: 'horas-25', nome: t('Dedicação'), descricao: t('Jogue por 25 horas.'), meta: { de: 'horas', valor: 25 } },
  { id: 'horas-50', nome: t('Veterano'), descricao: t('Jogue por 50 horas.'), meta: { de: 'horas', valor: 50 } },
  { id: 'horas-100', nome: t('Lenda'), descricao: t('Jogue por 100 horas.'), meta: { de: 'horas', valor: 100 } },
  { id: 'dias-3', nome: t('Só mais uma'), descricao: t('Jogue em 3 dias diferentes.'), meta: { de: 'dias', valor: 3 } },
  { id: 'dias-7', nome: t('Hábito'), descricao: t('Jogue em 7 dias diferentes.'), meta: { de: 'dias', valor: 7 } },
  { id: 'dias-30', nome: t('Companheiro de jornada'), descricao: t('Jogue em 30 dias diferentes.'), meta: { de: 'dias', valor: 30 } },
  { id: VOLTA, nome: t('Quanto tempo!'), descricao: t('Volte ao jogo depois de {dias} dias longe dele.', { dias: DIAS_DE_VOLTA }) }
]

type Medidas = Pick<Total, 'segundos' | 'dias' | 'feitas' | 'doSave'>

/** Quanto falta para a meta, em segundos ou em dias. */
const falta = ({ segundos, dias }: Medidas, { de, valor }: NonNullable<Conquista['meta']>) =>
  de === 'horas' ? valor * 3600 - segundos : valor - dias.length

/** Conquistas que a pessoa já merece e que ainda não foram anotadas. */
export const porAnotar = (total: Medidas, voltou = false): Conquista[] =>
  conquistasDoKymera().filter((c) => !(c.id in total.feitas) && (c.meta ? falta(total, c.meta) <= 0 : voltou))

export const ficouLonge = (antes: string | null, agora: Date): boolean =>
  antes !== null && agora.getTime() - Date.parse(antes) >= DIAS_DE_VOLTA * 86_400_000

const juntarDias = (listas: string[][]) => [...new Set(listas.flat())].sort().slice(-DIAS_GUARDADOS)

/** Fica a data mais antiga. Uma conquista sem data só vale se nenhum computador tiver uma. */
function juntarFeitas(listas: Registro['feitas'][]): Registro['feitas'] {
  const juntas: Registro['feitas'] = {}
  for (const [id, quando] of listas.flatMap((f) => Object.entries(f))) {
    const outra = juntas[id]
    juntas[id] = maisAntiga(quando, outra ?? null)
  }
  return juntas
}

/** A mais antiga das duas datas, porque a conquista foi feita uma vez só. */
const maisAntiga = (a: string | null, b: string | null) => (a && b ? (a < b ? a : b) : (a ?? b))

function juntarDoSave(listas: (DoSave | undefined)[]): DoSave | undefined {
  const [primeira, ...outras] = listas.filter((d) => d !== undefined)
  if (!primeira) return undefined
  const juntas: DoSave = { ...primeira, feitas: { ...primeira.feitas } }
  for (const { appId, total, feitas } of outras) {
    if (appId !== juntas.appId) continue
    juntas.total = Math.max(juntas.total, total)
    for (const [id, feita] of Object.entries(feitas)) {
      const outra = juntas.feitas[id]
      juntas.feitas[id] = outra ? { ...outra, feitaEm: maisAntiga(outra.feitaEm, feita.feitaEm) } : feita
    }
  }
  return juntas
}

/** O id de um jogo adicionado é único: repetido, é um computador antes e depois de perder o próprio arquivo. */
function somarSegundos(registros: Registro[]): number {
  const porJogo = new Map<string, number>()
  registros.forEach(({ jogo, segundos }, i) => {
    const id = ID_DE_LOJA.test(jogo) ? `${i} ${jogo}` : jogo
    porJogo.set(id, Math.max(porJogo.get(id) ?? 0, segundos))
  })
  return [...porJogo.values()].reduce((soma, s) => soma + s, 0)
}

/** Soma os registros de um jogo. O nome é o de quem jogou por último. */
export function somar(registros: Registro[]): Total | null {
  const [recente] = [...registros].sort((a, b) => (b.ultimaVez ?? '').localeCompare(a.ultimaVez ?? ''))
  if (!recente) return null
  const { chave, nome, origem, ultimaVez } = recente
  const doSave = juntarDoSave(registros.map((r) => r.doSave))
  return {
    chave,
    nome,
    origem,
    ultimaVez,
    segundos: somarSegundos(registros),
    dias: juntarDias(registros.map((r) => r.dias)),
    feitas: juntarFeitas(registros.map((r) => r.feitas)),
    ...(doSave && { doSave })
  }
}

/** Todos os jogos que continuam na biblioteca de algum computador. */
export function somarTudo(computadores: ProgressoDoComputador[]): Total[] {
  const porChave = new Map<string, Registro[]>()
  for (const registro of computadores.flatMap((c) => c.jogos)) {
    porChave.set(registro.chave, [...(porChave.get(registro.chave) ?? []), registro])
  }
  return [...porChave.values()].filter((rs) => rs.some((r) => !r.removido)).map((rs) => somar(rs)!)
}

/** Lê o que veio de um arquivo, que pode ter sido mexido pela pessoa ou feito por outra versão. */
export function lerProgresso(dados: unknown): ProgressoDoComputador | null {
  const { computador, jogos } = Object(dados) as Partial<ProgressoDoComputador>
  if (typeof computador !== 'string' || !Array.isArray(jogos)) return null
  return { computador, jogos: jogos.map(comOrigemDeHoje).filter(ehRegistro).map(semDoSaveRuim) }
}

/** Até a 0.33.0, `recomp` separava alguns jogos do PC. */
const comOrigemDeHoje = (v: unknown): unknown => {
  const registro = Object(v) as { origem?: unknown }
  return registro.origem === 'recomp' ? { ...registro, origem: 'manual' } : v
}

const ehData = (v: unknown) => v === null || (typeof v === 'string' && !Number.isNaN(Date.parse(v)))

const textoOuNada = (v: unknown) => v === null || typeof v === 'string'

function ehDoSave(v: unknown): v is DoSave {
  const d = Object(v) as Partial<Record<keyof DoSave, unknown>>
  return (
    typeof d.appId === 'string' &&
    Number.isSafeInteger(d.total) &&
    typeof d.feitas === 'object' &&
    d.feitas !== null &&
    Object.values(d.feitas).every(
      (f) =>
        typeof f?.nome === 'string' &&
        textoOuNada(f.descricao) &&
        textoOuNada(f.icone) &&
        (f.raridade === null || Number.isFinite(f.raridade)) &&
        ehData(f.feitaEm)
    )
  )
}

/** Só esta parte se perde, e o save a prova de novo. */
function semDoSaveRuim(registro: Registro): Registro {
  if (registro.doSave === undefined || ehDoSave(registro.doSave)) return registro
  const { doSave: _, ...resto } = registro
  return resto
}

function ehRegistro(v: unknown): v is Registro {
  const r = Object(v) as Partial<Record<keyof Registro, unknown>>
  return (
    typeof r.jogo === 'string' &&
    typeof r.chave === 'string' &&
    typeof r.nome === 'string' &&
    ORIGENS_DO_PROGRESSO.some((o) => o === r.origem) &&
    Number.isFinite(r.segundos) &&
    (r.segundos as number) >= 0 &&
    ehData(r.ultimaVez) &&
    Array.isArray(r.dias) &&
    r.dias.every((d) => typeof d === 'string') &&
    typeof r.feitas === 'object' &&
    r.feitas !== null &&
    Object.values(r.feitas).every(ehData)
  )
}

// Na tela

const SEM_NADA: Medidas = { segundos: 0, dias: [], feitas: {} }

/** As do Kymera e, onde ele lê o save, as da Steam. */
export function contagem(total: Medidas | null): Conquistas {
  const { feitas, doSave } = total ?? SEM_NADA
  const daSteam = Object.keys(doSave?.feitas ?? {}).length
  return {
    feitas: conquistasDoKymera().filter((c) => c.id in feitas).length + daSteam,
    // A Steam pode ter tirado uma que a pessoa já fez.
    total: conquistasDoKymera().length + Math.max(doSave?.total ?? 0, daSteam)
  }
}

function descreverFalta(total: Medidas, meta: NonNullable<Conquista['meta']>): string {
  const quanto = falta(total, meta)
  if (meta.de === 'dias') return quanto === 1 ? t('Falta 1 dia') : t('Faltam {quanto} dias', { quanto })
  const minutos = Math.ceil(quanto / 60)
  const [n, unidade] = minutos < 60 ? [minutos, 'min'] : [Math.ceil(minutos / 60), 'h']
  return n === 1 ? t('Falta 1 {unidade}', { unidade }) : t('Faltam {n} {unidade}', { n, unidade })
}

export const conquistasNaTela = (total: Medidas | null): ConquistaNaTela[] => {
  const medidas = total ?? SEM_NADA
  return conquistasDoKymera().map(({ id, nome, descricao, meta }) => {
    const feita = id in medidas.feitas
    return {
      nome,
      descricao,
      icone: null,
      feita,
      feitaEm: medidas.feitas[id] ?? null,
      raridade: null,
      fonte: 'kymera',
      ...(!feita && meta && { falta: descreverFalta(medidas, meta) })
    }
  })
}

export const feitasNaTela = (jogo: string, total: Medidas | null): ConquistaFeita[] => [
  ...conquistasNaTela(total)
    .filter((c) => c.feita)
    .map(({ nome, descricao, feitaEm }) => ({ jogo, nome: nome!, descricao, icone: null, feitaEm, raridade: null, fonte: 'kymera' as const })),
  ...Object.values(total?.doSave?.feitas ?? {}).map((c) => ({ jogo, ...c }))
]
