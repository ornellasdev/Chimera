import type { Procura } from './aprender'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'

/** Um jogo de `dados/lugares-dos-saves.json`, feito por `scripts/lugares-dos-saves.py`. */
export interface DadosDoJogo {
  nome: string
  steam?: number[]
  gog?: number[]
  /** Outros nomes da pasta de instalação. */
  pastas?: string[]
  /**
   * Cada um tem o sistema (`w`, `l` ou `*`), a loja (`s`, `g`, `e` ou `*`) e o caminho, como em
   * `w*<winAppData>/StardewValley/Saves`.
   */
  lugares?: string[]
  /** Parte do save fica no registro do Windows. */
  registro?: boolean
}

/** Jogo instalado neste computador, com o que ajuda a achar os saves. */
export interface JogoInstalado {
  id: string
  origem: 'manual' | 'emulador' | 'steam' | 'epic' | 'gog' | 'battlenet'
  nome: string
  /** Pasta de instalação ou, nos adicionados à mão, a do executável. */
  pasta: string | null
  /** O arquivo que abre um jogo adicionado à mão. */
  executavel?: string
  /** Windows simulado em que o jogo roda no Linux. */
  prefixo: string | null
}

/** Pasta em que há saves. O nome da raiz é o mesmo em todos os computadores, e o caminho dela não. */
export interface Lugar {
  raiz: string
  caminho: string
  /** Cada parte pode ter `*`, `?` e `<storeUserId>`. Vazio quer dizer a raiz inteira. */
  partes: string[]
  /** No Windows, e no que roda pelo Wine, maiúsculas e minúsculas são iguais. */
  semCaixa: boolean
}

/** Pasta que a pessoa escolheu. */
export const RAIZ_ESCOLHIDA = 'pasta'
/** Pastas de dentro de qualquer jogo. O nome dele pode estar logo acima. */
const PASTAS_COMUNS = new Set(['bin', 'binaries', 'win64', 'win32', 'x64', 'x86', 'game'])
/** Pastas em que as pessoas juntam jogos. Delas para cima, nenhum nome é o do jogo. */
const PASTAS_DE_JOGOS = new Set([
  'games', 'jogos', 'downloads', 'documents', 'documentos', 'desktop', 'área de trabalho',
  'program files', 'program files (x86)', 'drive_c', 'home', 'users', 'mnt', 'media', 'opt'
])
/** Arquivos que abrem jogos muito diferentes. */
const PROGRAMAS_COMUNS = new Set(['launcher', 'start', 'game', 'play', 'main', 'client', 'setup', 'run', 'app', 'application', 'jogo'])
const LETRA_DA_LOJA = { steam: 's', gog: 'g', epic: 'e', battlenet: '*', manual: '*', emulador: '*' } as const

/**
 * O Warzone e os Call of Duty novos vêm em um programa só, com o mesmo nome do jogo de 2003. Pelo nome, ele teria a
 * página e os saves do antigo.
 */
const NA_STEAM: Record<string, string | undefined> = { 'battlenet:auks': '1938090' }

export const simplificar = (nome: string) =>
  nome
    .normalize('NFD')
    .replace(/[\p{Diacritic}™®©]/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')

const EDICAO =
  /(?:\s*[:–—-]\s*[^:–—-]*\bedition|\s+(?:game of the year|digital deluxe|deluxe|ultimate|complete|gold|definitive|enhanced|special|premium|standard)\s+edition|\s+goty|\s+v?\d+(?:\.\d+)+)$/i

/** O nome sem a edição ou a versão, como em `Sea of Stars: Sunset Edition`. */
const semEdicao = (nome: string) => nome.trim().replace(EDICAO, '')

/** O nome do jogo dentro do nome do programa, como em `Hades2-Win64-Shipping.exe`. */
function nomeDoPrograma(executavel: string): string | null {
  const nome = basename(executavel)
    .replace(/\.[a-z0-9_]+$/i, '')
    .replace(/[-_ ]?(?:win(?:64|32)|x64|x86|linux|shipping)\b.*$/i, '')
  return PROGRAMAS_COMUNS.has(simplificar(nome)) ? null : nome
}

/** Sabe onde os jogos guardam os saves. A lista só é lida quando alguém pergunta. */
export class Catalogo {
  private indice: Map<string, DadosDoJogo> | null = null

  constructor(
    private readonly arquivo: string,
    private readonly casa = homedir()
  ) {}

  buscar(jogo: JogoInstalado): DadosDoJogo | null {
    // O save fica com o emulador. O jogo de mesmo nome da lista é o do PC.
    if (jogo.origem === 'emulador' || NA_STEAM[jogo.id]) return null
    const indice = (this.indice ??= this.ler())
    const [loja, numero] = jogo.id.split(':')
    const daLoja = (loja === 'steam' || loja === 'gog') && indice.get(`${loja}:${numero}`)
    if (daLoja) return daLoja
    // Na Steam, o número é certeza: um nome igual seria de outro jogo.
    if (loja === 'steam') return null
    const peloNome = indice.get(`nome:${simplificar(jogo.nome)}`)
    if (peloNome || !jogo.pasta) return peloNome ?? null
    for (const pasta of acima(jogo.pasta, this.casa)) {
      const achado = indice.get(`nome:${simplificar(basename(pasta))}`)
      if (achado) return achado
    }
    return null
  }

  /**
   * O jogo mais provável quando `buscar` não acha nenhum. Só diz onde procurar o save: a chave das cópias não muda por
   * causa dele, então as que já estão na nuvem continuam valendo.
   */
  buscarParecido(jogo: JogoInstalado): DadosDoJogo | null {
    if (jogo.origem !== 'manual') return null
    const indice = (this.indice ??= this.ler())
    const nomes = [jogo.nome, ...(jogo.pasta ? acima(jogo.pasta, this.casa).map((p) => basename(p)) : [])].map(semEdicao)
    const programa = jogo.executavel && nomeDoPrograma(jogo.executavel)
    for (const nome of programa ? [...nomes, programa] : nomes) {
      const achado = indice.get(`nome:${simplificar(nome)}`)
      if (achado) return achado
    }
    return null
  }

  /** Número na Steam de um jogo que não veio dela, para a página e o save serem do mesmo jogo. */
  naSteam(jogo: JogoInstalado): string | null {
    const certo = NA_STEAM[jogo.id]
    if (certo) return certo
    const numero = (this.buscar(jogo) ?? this.buscarParecido(jogo))?.steam?.[0]
    return numero === undefined ? null : String(numero)
  }

  /** Chave de hoje de uma cópia antiga: a lista pode ter mudado o número principal de um jogo. */
  chaveAtual(chave: string): string {
    const [origem, numero] = chave.split(':')
    const loja = origem === 'steam' || origem === 'gog' ? origem : 'manual'
    const dados = (this.indice ??= this.ler()).get(chave)
    return dados ? chaveDoJogo({ id: chave, origem: loja, nome: numero ?? chave, pasta: null, prefixo: null }, dados) : chave
  }

  /** O jogo adicionado à mão que a Steam abriu com este número. */
  aMaoPelaSteam(appId: string, jogos: JogoInstalado[]): JogoInstalado | null {
    const chave = this.chaveAtual(`steam:${appId}`)
    return jogos.find((j) => j.origem === 'manual' && chaveDoJogo(j, this.buscar(j)) === chave) ?? null
  }

  private ler(): Map<string, DadosDoJogo> {
    const indice = new Map<string, DadosDoJogo>()
    const repetidos = new Set<string>()
    for (const jogo of JSON.parse(readFileSync(this.arquivo, 'utf8')) as DadosDoJogo[]) {
      for (const n of jogo.steam ?? []) indice.set(`steam:${n}`, jogo)
      for (const n of jogo.gog ?? []) indice.set(`gog:${n}`, jogo)
      for (const nome of new Set([jogo.nome, ...(jogo.pastas ?? [])].map(simplificar))) {
        const chave = `nome:${nome}`
        if (!nome) continue
        if (indice.has(chave)) repetidos.add(chave)
        indice.set(chave, jogo)
      }
    }
    // Entre dois jogos com o mesmo nome, não dá para saber qual é.
    for (const chave of repetidos) indice.delete(chave)
    return indice
  }
}

const NIVEIS_ACIMA = 4

/**
 * A pasta e as que ficam logo acima, até a pasta da pessoa ou uma em que ela junta jogos. Sem esse limite, todo jogo
 * guardado em `/home` seria confundido com um chamado "Home".
 */
function acima(pasta: string, casa: string): string[] {
  const pastas: string[] = []
  for (let atual = pasta; pastas.length < NIVEIS_ACIMA && atual !== dirname(atual); atual = dirname(atual)) {
    if (atual === casa || PASTAS_DE_JOGOS.has(basename(atual).toLowerCase())) break
    pastas.push(atual)
  }
  return pastas.filter((p) => !PASTAS_COMUNS.has(basename(p).toLowerCase()))
}

/** O mesmo jogo tem a mesma chave em qualquer computador e loja. */
export function chaveDoJogo(jogo: JogoInstalado, dados: DadosDoJogo | null): string {
  if (dados?.steam) return `steam:${dados.steam[0]}`
  if (dados?.gog) return `gog:${dados.gog[0]}`
  if (jogo.origem === 'steam' || jogo.origem === 'gog') return jogo.id
  if (jogo.origem === 'emulador') return `emulador:${simplificar(jogo.nome) || jogo.id}`
  return `nome:${simplificar(dados?.nome ?? jogo.nome) || jogo.id}`
}

/** Pastas do sistema em que os jogos guardam saves. */
export interface Sistema {
  plataforma: NodeJS.Platform
  casa: string
  usuario: string
  /** Só no Windows. A pessoa pode ter mudado de lugar. */
  documentos: string
  ambiente: NodeJS.ProcessEnv
}

const primeira = (...pastas: string[]) => pastas.find((p) => existsSync(p)) ?? pastas[0]!

function raizesDoWindows({ casa, documentos, ambiente }: Sistema): Record<string, string> {
  return {
    winHome: casa,
    winDocuments: documentos,
    winAppData: ambiente.APPDATA || join(casa, 'AppData/Roaming'),
    winLocalAppData: ambiente.LOCALAPPDATA || join(casa, 'AppData/Local'),
    winLocalAppDataLow: join(casa, 'AppData/LocalLow'),
    winPublic: ambiente.PUBLIC || 'C:\\Users\\Public',
    winProgramData: ambiente.PROGRAMDATA || 'C:\\ProgramData'
  }
}

/** As mesmas pastas dentro do Proton ou do Wine, ou `null` se o jogo ainda não rodou nele. */
function raizesDoPrefixo(prefixo: string, usuario: string): Record<string, string> | null {
  const disco = [join(prefixo, 'pfx/drive_c'), join(prefixo, 'drive_c')].find((p) => existsSync(p))
  if (!disco) return null
  // O Proton usa sempre o mesmo nome, e o Wine, o da pessoa.
  const casa = primeira(join(disco, 'users/steamuser'), join(disco, 'users', usuario))
  return {
    winHome: casa,
    winDocuments: primeira(join(casa, 'Documents'), join(casa, 'My Documents')),
    winAppData: primeira(join(casa, 'AppData/Roaming'), join(casa, 'Application Data')),
    winLocalAppData: primeira(join(casa, 'AppData/Local'), join(casa, 'Local Settings/Application Data')),
    winLocalAppDataLow: join(casa, 'AppData/LocalLow'),
    winPublic: join(disco, 'users/Public'),
    winProgramData: join(disco, 'ProgramData')
  }
}

const raizesDoLinux = ({ casa, ambiente }: Sistema): Record<string, string> => ({
  home: casa,
  xdgConfig: ambiente.XDG_CONFIG_HOME || join(casa, '.config'),
  xdgData: ambiente.XDG_DATA_HOME || join(casa, '.local/share')
})

/** A lista às vezes escreve estas pastas a partir da pessoa. Com um nome só, o save não entra duas vezes. */
const DENTRO_DA_CASA: [string, string][] = [
  ['appdata/locallow/', 'winLocalAppDataLow'],
  ['appdata/local/', 'winLocalAppData'],
  ['appdata/roaming/', 'winAppData'],
  ['documents/', 'winDocuments'],
  ['my documents/', 'winDocuments']
]

function separar(modelo: string, windows: boolean): { raiz: string; resto: string } {
  const fim = modelo.indexOf('>')
  const raiz = modelo.slice(1, fim)
  const resto = modelo.slice(fim + 2)
  if (raiz !== 'home' || !windows) return { raiz, resto }
  const [inicio, nome] = DENTRO_DA_CASA.find(([p]) => resto.toLowerCase().startsWith(p)) ?? []
  return inicio ? { raiz: nome!, resto: resto.slice(inicio.length) } : { raiz: 'winHome', resto }
}

/** Onde procurar os saves de um jogo neste computador. */
export function lugaresDoJogo(
  jogo: JogoInstalado,
  dados: DadosDoJogo | null,
  sistema: Sistema,
  raizDaSteam: string | null
): Lugar[] {
  if (!dados?.lugares) return []
  const windows = sistema.plataforma === 'win32'
  const comuns: Record<string, string | null> = {
    base: pastaDeInstalacao(jogo, dados, sistema.casa),
    root: jogo.origem === 'steam' ? raizDaSteam : null
  }
  const doPrefixo = !windows && jogo.prefixo ? raizesDoPrefixo(jogo.prefixo, sistema.usuario) : null
  const ambientes = [
    ...(windows ? [{ sistema: 'w', raizes: raizesDoWindows(sistema) }] : []),
    ...(doPrefixo ? [{ sistema: 'w', raizes: doPrefixo }] : []),
    ...(windows ? [] : [{ sistema: 'l', raizes: raizesDoLinux(sistema) }])
  ]
  const lugares = new Map<string, Lugar>()
  for (const ambiente of ambientes) {
    const raizes: Record<string, string | null> = { ...comuns, ...ambiente.raizes }
    for (const texto of dados.lugares) {
      const [doSistema, loja] = texto
      if (doSistema !== '*' && doSistema !== ambiente.sistema) continue
      // Em um jogo adicionado à mão, não dá para saber a loja.
      if (loja !== '*' && jogo.origem !== 'manual' && loja !== LETRA_DA_LOJA[jogo.origem]) continue
      const { raiz, resto } = separar(texto.slice(2), ambiente.sistema === 'w')
      const caminho = raizes[raiz]
      if (!caminho) continue
      const [, numero = ''] = jogo.id.split(':')
      const partes = resto.split('/').map((p) => p.replaceAll('<storeGameId>', numero))
      lugares.set(`${raiz}/${partes.join('/')}`, { raiz, caminho, partes, semCaixa: ambiente.sistema === 'w' })
    }
  }
  return [...lugares.values()]
}

/** Onde procurar o que um jogo adicionado à mão gravou, quando a lista não conhece o lugar do save. */
export function ondeAprender(jogo: JogoInstalado, sistema: Sistema): Pick<Procura, 'raizes' | 'doJogo' | 'nomes'> {
  const windows = sistema.plataforma === 'win32'
  const doWindows = windows ? raizesDoWindows(sistema) : jogo.prefixo && raizesDoPrefixo(jogo.prefixo, sistema.usuario)
  const doLinux = windows ? null : raizesDoLinux(sistema)
  const pastas = jogo.pasta ? acima(jogo.pasta, sistema.casa) : []
  const programa = jogo.executavel && nomeDoPrograma(jogo.executavel)
  return {
    raizes: [
      ...(doWindows
        ? [
            join(doWindows.winHome!, 'Saved Games'),
            doWindows.winDocuments!,
            doWindows.winAppData!,
            doWindows.winLocalAppData!,
            doWindows.winLocalAppDataLow!,
            join(doWindows.winPublic!, 'Documents')
          ]
        : []),
      ...(doLinux ? [doLinux.xdgData!, doLinux.xdgConfig!] : [])
    ],
    // Um arquivo solto em Downloads não tem uma pasta própria.
    doJogo: pastas[0] === jogo.pasta ? jogo.pasta : null,
    nomes: [jogo.nome, semEdicao(jogo.nome), ...(programa ? [programa] : []), ...pastas.map((p) => basename(p))].map(simplificar)
  }
}

/** Nos jogos adicionados à mão, o executável pode estar em uma pasta de dentro. */
function pastaDeInstalacao({ origem, pasta }: JogoInstalado, { nome, pastas = [] }: DadosDoJogo, casa: string): string | null {
  if (origem !== 'manual' || !pasta) return pasta
  const nomes = new Set([nome, ...pastas].map(simplificar))
  return acima(pasta, casa).find((p) => nomes.has(simplificar(basename(p)))) ?? pasta
}
