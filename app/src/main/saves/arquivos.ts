import { createHash } from 'node:crypto'
import { constants, type Stats } from 'node:fs'
import { copyFile, lstat, mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Lugar } from './lugares'
import { criarZip, lerZip } from './zip'

/** Acima disto, quase sempre a pasta tem mais do que saves. */
export const LIMITE_DE_BYTES = 200 * 1024 * 1024
const LIMITE_DE_ARQUIVOS = 5000
const INDICE = 'kymera.json'
const TEMPORARIO = '.kymera-tmp'

/** Uma falha que dá para explicar à pessoa. */
export class ErroDeSave extends Error {}

export interface ArquivoDeSave {
  /** Raiz e caminho, com `/`, iguais em qualquer computador: `winAppData/StardewValley/Saves/Ana`. */
  chave: string
  caminho: string
  tamanho: number
  mudouEm: number
}

export interface Save {
  arquivos: ArquivoDeSave[]
  tamanho: number
  /** Do arquivo que mudou por último, em milissegundos. */
  mudouEm: number
  /** Igual em dois computadores que têm os mesmos arquivos com o mesmo conteúdo. */
  resumo: string
}

interface ItemDoIndice {
  chave: string
  sha256: string
  mudouEm: number
}

const sha256 = (dados: Uint8Array) => createHash('sha256').update(dados).digest('hex')

/** Número da conta da Steam das formas que os jogos usam para dar nome às pastas. */
function formasDaConta(steamId: string): string[] {
  const longo = BigInt(steamId)
  const curto = longo & 0xffffffffn
  return [longo, curto].flatMap((n) => [n.toString(), n.toString(16), n.toString(16).padStart(16, '0')])
}

function expressao(parte: string, semCaixa: boolean, conta: string[] | null): RegExp {
  const texto = parte
    .split(/(<storeUserId>|\*+|\?)/)
    .map((p) => {
      if (p === '<storeUserId>') return conta ? `(?:${conta.join('|')})` : '[^/]+'
      if (p.startsWith('*')) return '[^/]*'
      if (p === '?') return '[^/]'
      return p.replace(/[.+^${}()|[\]\\]/g, '\\$&')
    })
    .join('')
  return new RegExp(`^${texto}$`, semCaixa ? 'i' : '')
}

const variavel = (parte: string) => /[*?<]/.test(parte)

const listar = (pasta: string) => readdir(pasta).catch(() => [] as string[])
const olhar = (caminho: string): Promise<Stats | null> => stat(caminho).catch(() => null)

/** Nome que existe na pasta, ainda que com outras maiúsculas. */
async function nomeReal(pasta: string, nome: string, semCaixa: boolean): Promise<string | null> {
  if (await olhar(join(pasta, nome))) return nome
  if (!semCaixa) return null
  return (await listar(pasta)).find((n) => n.toLowerCase() === nome.toLowerCase()) ?? null
}

/** Caminhos que combinam com o lugar, em relação à raiz. */
async function combinar({ caminho, partes, semCaixa }: Lugar, conta: string[] | null): Promise<string[]> {
  let achados = ['']
  for (const parte of partes) {
    const proximos: string[] = []
    for (const antes of achados) {
      const pasta = join(caminho, antes)
      const nomes = variavel(parte)
        ? (await listar(pasta)).filter((n) => expressao(parte, semCaixa, conta).test(n))
        : [await nomeReal(pasta, parte, semCaixa)]
      for (const nome of nomes) if (nome) proximos.push(antes ? `${antes}/${nome}` : nome)
    }
    achados = proximos
  }
  return achados
}

/** Acha os arquivos de save que existem agora. */
export async function procurar(lugares: Lugar[], steamId: string | null): Promise<ArquivoDeSave[]> {
  const conta = steamId ? formasDaConta(steamId) : null
  const arquivos = new Map<string, ArquivoDeSave>()
  let bytes = 0

  const juntar = async (lugar: Lugar, relativo: string, primeiro: boolean): Promise<void> => {
    const caminho = join(lugar.caminho, relativo)
    // Um atalho dentro da pasta pode levar para qualquer lugar do computador.
    const info = primeiro ? await olhar(caminho) : await lstat(caminho).catch(() => null)
    if (info?.isDirectory()) {
      for (const nome of await listar(caminho)) await juntar(lugar, relativo ? `${relativo}/${nome}` : nome, false)
      return
    }
    if (!info?.isFile() || caminho.endsWith(TEMPORARIO)) return
    const chave = `${lugar.raiz}/${relativo}`
    if (arquivos.has(chave.toLowerCase())) return
    arquivos.set(chave.toLowerCase(), { chave, caminho, tamanho: info.size, mudouEm: info.mtimeMs })
    bytes += info.size
    if (bytes > LIMITE_DE_BYTES || arquivos.size > LIMITE_DE_ARQUIVOS) {
      throw new ErroDeSave('A pasta deste save passa de 200 MB ou de 5 mil arquivos. Escolha só a pasta do save.')
    }
  }

  for (const lugar of lugares) {
    let achados = await combinar(lugar, conta)
    // Alguns jogos dão à pasta um número próprio. Na pasta da Steam, ele é sempre o da conta.
    if (achados.length === 0 && conta && lugar.raiz !== 'root' && lugar.partes.some((p) => p.includes('<storeUserId>'))) {
      achados = await combinar(lugar, null)
    }
    for (const relativo of achados) await juntar(lugar, relativo, true)
  }
  return [...arquivos.values()].sort((a, b) => (a.chave.toLowerCase() < b.chave.toLowerCase() ? -1 : 1))
}

function resumir(itens: { chave: string; sha256: string }[]): string {
  const linhas = itens.map((i) => `${i.chave.toLowerCase()}\0${i.sha256}\n`).sort()
  return createHash('sha256').update(linhas.join('')).digest('hex')
}

/** Lê os saves daqui. Lembra o resumo de cada arquivo enquanto ele não mudar. */
export class Leitor {
  private readonly vistos = new Map<string, { tamanho: number; mudouEm: number; sha256: string }>()

  /** `null` se não houver nenhum arquivo. */
  async ler(lugares: Lugar[], steamId: string | null): Promise<Save | null> {
    const arquivos = await procurar(lugares, steamId)
    if (arquivos.length === 0) return null
    const itens: { chave: string; sha256: string }[] = []
    for (const { chave, caminho, tamanho, mudouEm } of arquivos) {
      let visto = this.vistos.get(caminho)
      if (visto?.tamanho !== tamanho || visto.mudouEm !== mudouEm) {
        visto = { tamanho, mudouEm, sha256: sha256(await readFile(caminho)) }
        this.vistos.set(caminho, visto)
      }
      itens.push({ chave, sha256: visto.sha256 })
    }
    return {
      arquivos,
      tamanho: arquivos.reduce((soma, a) => soma + a.tamanho, 0),
      mudouEm: arquivos.reduce((maior, a) => Math.max(maior, a.mudouEm), 0),
      resumo: resumir(itens)
    }
  }
}

/** Monta o arquivo do backup. Falha se o jogo gravar algo durante a leitura. */
export async function empacotar(jogo: string, nome: string, { arquivos, resumo }: Save): Promise<Buffer<ArrayBuffer>> {
  const entradas: { nome: string; dados: Uint8Array }[] = []
  const itens: ItemDoIndice[] = []
  for (const { chave, caminho, mudouEm } of arquivos) {
    const dados = await readFile(caminho)
    itens.push({ chave, sha256: sha256(dados), mudouEm })
    entradas.push({ nome: chave, dados })
  }
  if (resumir(itens) !== resumo) throw new ErroDeSave('O save mudou durante o backup. Tente de novo com o jogo fechado.')
  const indice = JSON.stringify({ formato: 1, jogo, nome, resumo, arquivos: itens }, null, 2)
  return criarZip([{ nome: INDICE, dados: Buffer.from(indice) }, ...entradas])
}

export interface Pacote {
  arquivos: { chave: string; dados: Buffer; mudouEm: number }[]
}

/** Abre um backup e confere cada arquivo. Nada é gravado. */
export async function desempacotar(bytes: Uint8Array, resumo: string): Promise<Pacote> {
  try {
    // A folga é para o índice.
    const zip = await lerZip(bytes, LIMITE_DE_BYTES + 16 * 1024 * 1024)
    const { formato, arquivos } = JSON.parse(zip.get(INDICE)?.toString() ?? '{}') as {
      formato?: number
      arquivos?: ItemDoIndice[]
    }
    if (formato !== 1 || !arquivos?.length) throw new Error('O backup não tem um índice que o Kymera entende')
    const itens = arquivos.map(({ chave, sha256: esperado, mudouEm }) => {
      const dados = zip.get(chave)
      if (!dados || sha256(dados) !== esperado) throw new Error('O backup está estragado')
      return { chave, sha256: esperado, dados, mudouEm: Number(mudouEm) || Date.now() }
    })
    if (resumir(itens) !== resumo) throw new Error('O backup não é o que a lista diz')
    return { arquivos: itens }
  } catch (erro) {
    console.error('Backup:', erro)
    throw new ErroDeSave('Este backup está estragado, então o Kymera não mexeu no seu save. Tente outra cópia.')
  }
}

const raizDe = (chave: string) => chave.slice(0, chave.indexOf('/'))

/** Só aceita caminhos que o próprio jogo usa. Assim, um backup alterado não grava em outra pasta. */
function lugarDaChave(chave: string, lugares: Lugar[]): Lugar | null {
  const [raiz, ...partes] = chave.split('/')
  const invalida = partes.some((p) => p === '' || p === '.' || p === '..' || /[\\\0]/.test(p))
  if (invalida || partes.length === 0) return null
  return (
    lugares.find(
      (l) =>
        l.raiz === raiz &&
        partes.length >= l.partes.length &&
        l.partes.every((p, i) => expressao(p, true, null).test(partes[i]!))
    ) ?? null
  )
}

/** Usa as pastas que já existem, ainda que com outras maiúsculas. */
async function destino(chave: string, { caminho, semCaixa }: Lugar): Promise<string> {
  let atual = caminho
  for (const parte of chave.split('/').slice(1)) atual = join(atual, (await nomeReal(atual, parte, semCaixa)) ?? parte)
  return atual
}

interface Troca {
  /** Save que está no computador agora. */
  atual: Save | null
  pacote: Pacote
  lugares: Lugar[]
  /** Onde fica uma cópia do save atual, para desfazer se algo falhar. */
  reserva: string
}

/**
 * Troca o save daqui pelo do backup. Se algo falhar no meio, o save anterior volta. A reserva continua
 * no disco até a próxima restauração do mesmo jogo.
 */
export async function trocar({ atual, pacote, lugares, reserva }: Troca): Promise<void> {
  const novos: { caminho: string; temporario: string; dados: Buffer; mudouEm: number }[] = []
  for (const { chave, dados, mudouEm } of pacote.arquivos) {
    const lugar = lugarDaChave(chave, lugares)
    if (!lugar || (process.platform === 'win32' && /[:*?"<>|]/.test(chave))) {
      throw new ErroDeSave('Este backup tem arquivos que o jogo não usa neste computador. Nada foi trocado.')
    }
    const caminho = await destino(chave, lugar)
    novos.push({ caminho, temporario: caminho + TEMPORARIO, dados, mudouEm })
  }
  // O jogo de Linux e o de Windows podem ter saves separados: só sai o que está nas raízes do backup.
  const raizes = new Set(pacote.arquivos.map((a) => raizDe(a.chave)))
  const antigos = (atual?.arquivos ?? []).filter((a) => raizes.has(raizDe(a.chave)))

  const daqui = new Set(antigos.map((a) => a.caminho))
  for (const { caminho } of novos) {
    if (!daqui.has(caminho) && (await olhar(caminho))) {
      throw new ErroDeSave('Este backup é de outra conta, que também tem save neste computador. Nada foi trocado.')
    }
  }

  await rm(reserva, { recursive: true, force: true })
  await mkdir(reserva, { recursive: true })
  const guardados: { caminho: string; copia: string }[] = []
  for (const [i, { caminho }] of antigos.entries()) {
    const copia = join(reserva, String(i))
    await copyFile(caminho, copia, constants.COPYFILE_EXCL)
    guardados.push({ caminho, copia })
  }
  await writeFile(
    join(reserva, 'lista.json'),
    JSON.stringify(guardados.map(({ caminho }, i) => ({ arquivo: String(i), caminho })), null, 2)
  )

  try {
    // Tudo é gravado ao lado antes de a primeira troca acontecer, porque o disco pode estar cheio.
    for (const { caminho, temporario, dados, mudouEm } of novos) {
      await mkdir(dirname(caminho), { recursive: true })
      await writeFile(temporario, dados)
      await utimes(temporario, new Date(), new Date(mudouEm))
    }
  } catch (erro) {
    await limpar(novos)
    throw erro
  }
  const mantidos = new Set(novos.map((n) => n.caminho))
  try {
    for (const { caminho, temporario } of novos) await rename(temporario, caminho)
    for (const { caminho } of guardados) if (!mantidos.has(caminho)) await rm(caminho, { force: true })
  } catch (erro) {
    console.error('A restauração falhou, e o save anterior vai voltar:', erro)
    await limpar(novos)
    for (const { caminho } of novos) if (!daqui.has(caminho)) await rm(caminho, { force: true }).catch(() => {})
    let falhou = false
    for (const { caminho, copia } of guardados) {
      await copyFile(copia, caminho).catch((falha) => {
        falhou = true
        console.error('Não foi possível devolver um arquivo:', falha)
      })
    }
    if (falhou) {
      throw new ErroDeSave(`A restauração falhou no meio. O save anterior está guardado em ${reserva} e no Google Drive.`)
    }
    throw new ErroDeSave('Não foi possível trocar o save, então o anterior continua no lugar. Feche o jogo e tente de novo.')
  }
}

const limpar = async (novos: { temporario: string }[]) => {
  for (const { temporario } of novos) await rm(temporario, { force: true }).catch(() => {})
}
