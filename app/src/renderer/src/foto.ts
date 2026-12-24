/** Lado da foto enviada, em pixels. O maior lugar em que ela aparece tem 164. */
export const LADO_DA_FOTO = 320
/** O servidor recusa fotos maiores. Em base64, cada 3 bytes viram 4 letras. */
const LETRAS_NA_FOTO = Math.floor((80 * 1024) / 3) * 4
/** Fotos de câmera são reduzidas antes, para o ajuste não travar. */
const LADO_MAXIMO = 1600
const QUALIDADES = [0.88, 0.75, 0.6, 0.4, 0.2]

export const ZOOM_MAXIMO = 4

/** Parte quadrada da imagem que vira a foto. O centro vai em pixels da imagem. */
export interface Recorte {
  x: number
  y: number
  zoom: number
}

interface Tamanho {
  width: number
  height: number
}

export const ladoDoRecorte = ({ width, height }: Tamanho, zoom: number) => Math.min(width, height) / zoom

export const centralizar = ({ width, height }: Tamanho): Recorte => ({ x: width / 2, y: height / 2, zoom: 1 })

const entre = (minimo: number, valor: number, maximo: number) => Math.max(minimo, Math.min(valor, maximo))

/** Impede que o recorte saia da imagem. */
export function limitar(imagem: Tamanho, recorte: Recorte): Recorte {
  const zoom = entre(1, recorte.zoom, ZOOM_MAXIMO)
  const metade = ladoDoRecorte(imagem, zoom) / 2
  return {
    x: entre(metade, recorte.x, imagem.width - metade),
    y: entre(metade, recorte.y, imagem.height - metade),
    zoom
  }
}

/** Falha se o arquivo não for uma imagem que o aplicativo saiba abrir. */
export async function abrirImagem(arquivo: Blob): Promise<HTMLCanvasElement> {
  const imagem = await createImageBitmap(arquivo)
  const escala = Math.min(1, LADO_MAXIMO / Math.max(imagem.width, imagem.height))
  const tela = document.createElement('canvas')
  tela.width = Math.max(1, Math.round(imagem.width * escala))
  tela.height = Math.max(1, Math.round(imagem.height * escala))
  const pincel = tela.getContext('2d')!
  pincel.imageSmoothingQuality = 'high'
  pincel.drawImage(imagem, 0, 0, tela.width, tela.height)
  imagem.close()
  return tela
}

export function desenhar(tela: HTMLCanvasElement, imagem: HTMLCanvasElement, recorte: Recorte): void {
  const lado = ladoDoRecorte(imagem, recorte.zoom)
  const pincel = tela.getContext('2d')!
  // O JPEG não tem transparência.
  pincel.fillStyle = '#14171d'
  pincel.fillRect(0, 0, tela.width, tela.height)
  pincel.imageSmoothingQuality = 'high'
  pincel.drawImage(imagem, recorte.x - lado / 2, recorte.y - lado / 2, lado, lado, 0, 0, tela.width, tela.height)
}

/** JPEG em base64. Desenhar de novo também tira o local e os outros dados que a câmera grava no arquivo. */
export function gerarFoto(imagem: HTMLCanvasElement, recorte: Recorte): string {
  const tela = document.createElement('canvas')
  tela.width = tela.height = LADO_DA_FOTO
  desenhar(tela, imagem, recorte)
  let foto = ''
  for (const qualidade of QUALIDADES) {
    foto = tela.toDataURL('image/jpeg', qualidade).split(',')[1]!
    if (foto.length <= LETRAS_NA_FOTO) break
  }
  return foto
}
