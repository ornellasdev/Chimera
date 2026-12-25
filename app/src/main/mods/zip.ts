import { createReadStream, createWriteStream } from 'node:fs'
import { open } from 'node:fs/promises'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { crc32, createInflateRaw } from 'node:zlib'

const LOCAL = 0x04034b50
const CENTRAL = 0x02014b50
const FIM = 0x06054b50
const UTF8 = 0x0800
const CIFRADO = 0x0001
const GUARDADO = 0
const DEFLATE = 8
const TAMANHO_DO_FIM = 22
const MAIOR_COMENTARIO = 0xffff
/** O índice de um mod com centenas de milhares de arquivos não passa disto. */
const MAIOR_INDICE = 64 * 1024 * 1024
/** Marca os arquivos que só cabem no formato ZIP64. */
const ZIP64 = 0xffffffff

/** Uma falha que dá para explicar à pessoa. */
export class ErroDeZip extends Error {}

export interface EntradaDoZip {
  /** Com `/`, como está no arquivo. Quem usa precisa conferir se o caminho é seguro. */
  nome: string
  tamanho: number
  comprimido: number
  metodo: number
  soma: number
  posicao: number
}

const ESTRAGADO = 'Esse .zip está estragado. Baixe o mod de novo.'

/** Lê o índice de um .zip feito por qualquer programa, sem abrir os arquivos. */
export async function listarZip(caminho: string): Promise<EntradaDoZip[]> {
  const arquivo = await open(caminho)
  try {
    const { size } = await arquivo.stat()
    const ler = async (posicao: number, quantos: number) => {
      const dados = Buffer.alloc(quantos)
      const { bytesRead } = await arquivo.read(dados, 0, quantos, posicao)
      if (bytesRead !== quantos) throw new ErroDeZip(ESTRAGADO)
      return dados
    }
    const quantos = Math.min(size, TAMANHO_DO_FIM + MAIOR_COMENTARIO)
    const cauda = await ler(size - quantos, quantos)
    let fim = cauda.length - TAMANHO_DO_FIM
    // Pode haver um comentário depois do fim.
    while (fim >= 0 && cauda.readUInt32LE(fim) !== FIM) fim--
    if (fim < 0) throw new ErroDeZip('Esse arquivo não é um .zip.')
    const total = cauda.readUInt16LE(fim + 10)
    const tamanhoDoIndice = cauda.readUInt32LE(fim + 12)
    const inicio = cauda.readUInt32LE(fim + 16)
    if (inicio === ZIP64 || tamanhoDoIndice > MAIOR_INDICE || total === 0xffff) {
      throw new ErroDeZip('Esse .zip é grande demais. Extraia o mod e escolha a pasta dele.')
    }
    const indice = await ler(inicio, tamanhoDoIndice)

    const entradas: EntradaDoZip[] = []
    let posicao = 0
    for (let i = 0; i < total; i++) {
      if (posicao + 46 > indice.length || indice.readUInt32LE(posicao) !== CENTRAL) throw new ErroDeZip(ESTRAGADO)
      const marcas = indice.readUInt16LE(posicao + 8)
      const letras = indice.readUInt16LE(posicao + 28)
      const sobra = indice.readUInt16LE(posicao + 30) + indice.readUInt16LE(posicao + 32)
      const bytes = indice.subarray(posicao + 46, posicao + 46 + letras)
      const entrada = {
        nome: bytes.toString(marcas & UTF8 ? 'utf8' : 'latin1').replaceAll('\\', '/'),
        metodo: indice.readUInt16LE(posicao + 10),
        soma: indice.readUInt32LE(posicao + 16),
        comprimido: indice.readUInt32LE(posicao + 20),
        tamanho: indice.readUInt32LE(posicao + 24),
        posicao: indice.readUInt32LE(posicao + 42)
      }
      posicao += 46 + letras + sobra
      if (entrada.nome.endsWith('/')) continue
      if (marcas & CIFRADO) throw new ErroDeZip('Esse .zip tem senha. Extraia o mod e escolha a pasta dele.')
      if ([entrada.tamanho, entrada.comprimido, entrada.posicao].includes(ZIP64) || ![GUARDADO, DEFLATE].includes(entrada.metodo)) {
        throw new ErroDeZip('O Kymera não consegue abrir esse .zip. Extraia o mod e escolha a pasta dele.')
      }
      entradas.push(entrada)
    }
    return entradas
  } finally {
    await arquivo.close()
  }
}

/** Grava um arquivo do .zip em `destino`, que não pode existir, e confere o conteúdo. */
export async function extrair(caminho: string, entrada: EntradaDoZip, destino: string): Promise<void> {
  const arquivo = await open(caminho)
  let inicio: number
  try {
    const cabecalho = Buffer.alloc(30)
    const { bytesRead } = await arquivo.read(cabecalho, 0, 30, entrada.posicao)
    if (bytesRead !== 30 || cabecalho.readUInt32LE(0) !== LOCAL) throw new ErroDeZip(ESTRAGADO)
    inicio = entrada.posicao + 30 + cabecalho.readUInt16LE(26) + cabecalho.readUInt16LE(28)
  } finally {
    await arquivo.close()
  }

  let soma = 0
  let lidos = 0
  const conferir = new Transform({
    transform(parte: Buffer, _, pronto) {
      lidos += parte.length
      // Um arquivo malfeito não pode encher o disco.
      if (lidos > entrada.tamanho) return pronto(new ErroDeZip(ESTRAGADO))
      soma = crc32(parte, soma)
      pronto(null, parte)
    }
  })
  const origem =
    entrada.comprimido === 0
      ? Readable.from([])
      : createReadStream(caminho, { start: inicio, end: inicio + entrada.comprimido - 1 })
  const gravar = createWriteStream(destino, { flags: 'wx' })
  try {
    if (entrada.metodo === DEFLATE) await pipeline(origem, createInflateRaw(), conferir, gravar)
    else await pipeline(origem, conferir, gravar)
  } catch (erro) {
    // As falhas do zlib não têm o caminho de um arquivo.
    throw String((erro as NodeJS.ErrnoException).code).startsWith('Z_') ? new ErroDeZip(ESTRAGADO) : erro
  }
  if (lidos !== entrada.tamanho || soma !== entrada.soma) throw new ErroDeZip(ESTRAGADO)
}
