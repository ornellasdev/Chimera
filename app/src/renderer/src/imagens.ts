import { BYTES_NA_IMAGEM, BYTES_NA_PREVIA } from '../../compartilhado/anexos'
import type { ImagemNaTela, ImagemNova, ResultadoCom } from '../../compartilhado/api'
import { formatarTamanho } from './formato'
import { t } from '../../compartilhado/idioma'

/** Em pixels no total, para uma captura comprida continuar legível. */
const AREA_DA_IMAGEM = 2048 * 2048
const AREA_DA_PREVIA = 640 * 640
const LADO_MAXIMO = 8192
const QUALIDADES = [0.85, 0.7, 0.5, 0.3]
/** O servidor guarda por uma hora a imagem que ainda não foi em uma mensagem. */
const VALIDADE_MS = 50 * 60_000
/** Do formato WebP: o arquivo tem vários quadros. */
const ANIMADO = 0x02

/** Imagem escolhida, já do jeito que vai para o servidor. */
export interface ImagemPronta extends ImagemNova {
  /** Como ela aparece antes de o servidor responder. */
  tela: ImagemNaTela
  /** Depois que o servidor a guardou, para uma nova tentativa não enviar tudo outra vez. */
  guardada?: { id: string; quando: number }
}

const emLetras = (bytes: number) => Math.ceil(bytes / 3) * 4

function reduzir(imagem: ImageBitmap, area: number): HTMLCanvasElement {
  const { width, height } = imagem
  const escala = Math.min(1, Math.sqrt(area / (width * height)), LADO_MAXIMO / Math.max(width, height))
  const tela = document.createElement('canvas')
  tela.width = Math.max(1, Math.round(width * escala))
  tela.height = Math.max(1, Math.round(height * escala))
  const pincel = tela.getContext('2d')!
  pincel.imageSmoothingQuality = 'high'
  pincel.drawImage(imagem, 0, 0, tela.width, tela.height)
  return tela
}

function emWebp(tela: HTMLCanvasElement, limite: number): string {
  let base64 = ''
  for (const qualidade of QUALIDADES) {
    base64 = tela.toDataURL('image/webp', qualidade).split(',')[1]!
    if (base64.length <= emLetras(limite)) break
  }
  return base64
}

const emBase64 = (arquivo: Blob) =>
  new Promise<string>((resolver, rejeitar) => {
    const leitor = new FileReader()
    leitor.onload = () => resolver(String(leitor.result).split(',')[1]!)
    leitor.onerror = () => rejeitar(leitor.error)
    leitor.readAsDataURL(arquivo)
  })

/** O tipo de uma imagem que se mexe, que vai como está. As outras são desenhadas de novo. */
async function tipoAnimado(arquivo: Blob): Promise<'image/webp' | 'image/gif' | null> {
  const bytes = new Uint8Array(await arquivo.slice(0, 21).arrayBuffer())
  const texto = String.fromCharCode(...bytes)
  if (/^GIF8[79]a/.test(texto)) return 'image/gif'
  const comVarios = texto.startsWith('RIFF') && texto.slice(8, 16) === 'WEBPVP8X' && (bytes[20]! & ANIMADO) !== 0
  return comVarios ? 'image/webp' : null
}

function montar(tipo: string, largura: number, altura: number, imagem: string, previa: string | null): ImagemPronta {
  const endereco = `data:${tipo};base64,${imagem}`
  const tela = { id: crypto.randomUUID(), largura, altura, endereco, previa: previa ? `data:image/webp;base64,${previa}` : endereco }
  return { tela, imagem, previa }
}

/** Desenhar a imagem de novo a deixa menor e tira o lugar e os outros dados que a câmera grava no arquivo. */
export async function prepararImagem(arquivo: Blob): Promise<ResultadoCom<{ imagem: ImagemPronta }>> {
  let quadro: ImageBitmap
  try {
    quadro = await createImageBitmap(arquivo)
  } catch {
    return { ok: false, erro: t('O Kymera não conseguiu abrir esse arquivo. Use uma imagem JPEG, PNG, WebP ou GIF.') }
  }
  try {
    const animado = await tipoAnimado(arquivo)
    if (animado) {
      if (arquivo.size > BYTES_NA_IMAGEM) {
        return { ok: false, erro: t('Uma imagem que se mexe pode ter até 3 MB, e essa tem {tamanho}.', { tamanho: formatarTamanho(arquivo.size) }) }
      }
      return { ok: true, imagem: montar(animado, quadro.width, quadro.height, await emBase64(arquivo), null) }
    }
    const inteira = reduzir(quadro, AREA_DA_IMAGEM)
    const { width: largura, height: altura } = inteira
    const previa = largura * altura > AREA_DA_PREVIA ? emWebp(reduzir(quadro, AREA_DA_PREVIA), BYTES_NA_PREVIA) : null
    return { ok: true, imagem: montar('image/webp', largura, altura, emWebp(inteira, BYTES_NA_IMAGEM), previa) }
  } finally {
    quadro.close()
  }
}

/** Guarda no servidor as imagens que ainda não estão lá. */
export async function guardarImagens(imagens: ImagemPronta[]): Promise<ResultadoCom<{ ids: string[] }>> {
  const ids: string[] = []
  for (const pronta of imagens) {
    if (!pronta.guardada || Date.now() - pronta.guardada.quando > VALIDADE_MS) {
      const resultado = await window.kymera.anexos.guardarImagem({ imagem: pronta.imagem, previa: pronta.previa })
      if (!resultado.ok) return resultado
      pronta.guardada = { id: resultado.id, quando: Date.now() }
    }
    ids.push(pronta.guardada.id)
  }
  return { ok: true, ids }
}
