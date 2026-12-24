import { promisify } from 'node:util'
import { crc32, deflateRaw, inflateRaw } from 'node:zlib'

const comprimir = promisify(deflateRaw)
const expandir = promisify(inflateRaw) as (dados: Uint8Array, opcoes: { maxOutputLength: number }) => Promise<Buffer>

const LOCAL = 0x04034b50
const CENTRAL = 0x02014b50
const FIM = 0x06054b50
/** Nomes em UTF-8. */
const UTF8 = 0x0800
const DEFLATE = 8

export interface Entrada {
  nome: string
  dados: Uint8Array
}

/** Um .zip comum, para a pessoa também conseguir abrir o backup sem o Kymera. */
export async function criarZip(entradas: Entrada[]): Promise<Buffer<ArrayBuffer>> {
  const partes: Uint8Array[] = []
  const indice: Uint8Array[] = []
  let posicao = 0
  for (const { nome, dados } of entradas) {
    const texto = Buffer.from(nome)
    const comprimido = await comprimir(dados)
    // A parte que se repete nos dois cabeçalhos, depois da assinatura.
    const comum = Buffer.alloc(26)
    comum.writeUInt16LE(20, 0)
    comum.writeUInt16LE(UTF8, 2)
    comum.writeUInt16LE(DEFLATE, 4)
    // 1º de janeiro de 1980, a menor data do formato. As datas certas estão em `kymera.json`.
    comum.writeUInt16LE(0x21, 8)
    comum.writeUInt32LE(crc32(dados), 10)
    comum.writeUInt32LE(comprimido.length, 14)
    comum.writeUInt32LE(dados.length, 18)
    comum.writeUInt16LE(texto.length, 22)

    const assinatura = Buffer.alloc(4)
    assinatura.writeUInt32LE(LOCAL)
    partes.push(assinatura, comum, texto, comprimido)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(CENTRAL, 0)
    central.writeUInt16LE(20, 4)
    comum.copy(central, 6)
    central.writeUInt32LE(posicao, 42)
    indice.push(central, texto)
    posicao += 30 + texto.length + comprimido.length
  }
  const tamanhoDoIndice = indice.reduce((soma, p) => soma + p.length, 0)
  const fim = Buffer.alloc(22)
  fim.writeUInt32LE(FIM, 0)
  fim.writeUInt16LE(entradas.length, 8)
  fim.writeUInt16LE(entradas.length, 10)
  fim.writeUInt32LE(tamanhoDoIndice, 12)
  fim.writeUInt32LE(posicao, 16)
  return Buffer.concat([...partes, ...indice, fim])
}

/** Lê um .zip feito por `criarZip`. Falha se ele estiver estragado ou passar de `limite` bytes abertos. */
export async function lerZip(bytes: Uint8Array, limite: number): Promise<Map<string, Buffer>> {
  const zip = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const fim = zip.length - 22
  if (fim < 0 || zip.readUInt32LE(fim) !== FIM) throw new Error('O arquivo não é um backup')
  const quantas = zip.readUInt16LE(fim + 10)
  let posicao = zip.readUInt32LE(fim + 16)
  let restante = limite
  const arquivos = new Map<string, Buffer>()
  for (let i = 0; i < quantas; i++) {
    if (zip.readUInt32LE(posicao) !== CENTRAL) throw new Error('O índice do backup está estragado')
    const soma = zip.readUInt32LE(posicao + 16)
    const comprimido = zip.readUInt32LE(posicao + 20)
    const tamanho = zip.readUInt32LE(posicao + 24)
    const letras = zip.readUInt16LE(posicao + 28)
    const sobra = zip.readUInt16LE(posicao + 30) + zip.readUInt16LE(posicao + 32)
    const local = zip.readUInt32LE(posicao + 42)
    const nome = zip.toString('utf8', posicao + 46, posicao + 46 + letras)
    posicao += 46 + letras + sobra
    if ((restante -= tamanho) < 0) throw new Error('O backup é grande demais')
    const inicio = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    const dados = await expandir(zip.subarray(inicio, inicio + comprimido), { maxOutputLength: Math.max(tamanho, 1) })
    if (dados.length !== tamanho || crc32(dados) !== soma) throw new Error('O backup está estragado')
    arquivos.set(nome, dados)
  }
  return arquivos
}
