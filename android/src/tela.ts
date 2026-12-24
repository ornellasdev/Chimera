import { celular } from './motor/celular'

/** O que o `TelaService` põe no primeiro byte de cada pacote. */
const RECOMECO = 2
const CHAVE = 1
/** Depois do tipo vem o instante da imagem, em microssegundos. */
const CABECALHO = 9
/** Com mais imagens na fila, o celular não está dando conta, e as novas esperam a próxima imagem inteira. */
const FILA_MAXIMA = 8
const FORMATO: VideoDecoderConfig = { codec: 'avc1.42E02A', optimizeForLatency: true }

interface Canal {
  onmessage: ((evento: { data: ArrayBuffer }) => void) | null
  postMessage(texto: string): void
}
/** O Chrome tem, mas os tipos do TypeScript ainda não. */
declare const MediaStreamTrackGenerator: {
  new (opcoes: { kind: 'video' }): MediaStreamTrack & { writable: WritableStream<VideoFrame> }
}
declare global {
  interface Window {
    telaDoCelular?: Canal
  }
}

/** Diz se este Android consegue. O navegador interno dele não captura a tela, então a captura é nativa. */
export const daParaTransmitir = () =>
  window.telaDoCelular !== undefined && 'VideoDecoder' in window && 'MediaStreamTrackGenerator' in window

/**
 * Captura a tela em H.264 na parte nativa e devolve as imagens como uma trilha, que funciona mesmo com
 * o Kymera em segundo plano. Nula se a pessoa recusar.
 */
export async function capturarTela(): Promise<{ tela: MediaStream; parar: () => void } | null> {
  const canal = window.telaDoCelular!
  const { aceitou } = await celular.capturarTela()
  if (!aceitou) return null
  const trilha = new MediaStreamTrackGenerator({ kind: 'video' })
  const escritor = trilha.writable.getWriter()
  let esperandoChave = true
  let decodificador = criar()

  function criar() {
    const novo = new VideoDecoder({
      output: (imagem) => {
        if ((escritor.desiredSize ?? 0) <= 0) return imagem.close()
        escritor.write(imagem).catch(() => imagem.close())
      },
      error: (erro) => {
        console.error('Tela:', erro)
        if (decodificador === novo) recomecar()
      }
    })
    novo.configure(FORMATO)
    return novo
  }
  function recomecar() {
    if (decodificador.state !== 'closed') decodificador.close()
    decodificador = criar()
    esperandoChave = true
    canal.postMessage('chave')
  }

  canal.onmessage = ({ data }) => {
    const dados = new DataView(data)
    const tipo = dados.getUint8(0)
    // A tela girou, e as imagens novas têm outro tamanho.
    if (tipo === RECOMECO) return recomecar()
    if (decodificador.decodeQueueSize > FILA_MAXIMA && !esperandoChave) {
      esperandoChave = true
      canal.postMessage('chave')
    }
    if (esperandoChave && tipo !== CHAVE) return
    esperandoChave = false
    decodificador.decode(
      new EncodedVideoChunk({
        type: tipo === CHAVE ? 'key' : 'delta',
        timestamp: Number(dados.getBigInt64(1)),
        data: new Uint8Array(data, CABECALHO)
      })
    )
  }
  canal.postMessage('comecar')

  const parar = () => {
    canal.onmessage = null
    if (decodificador.state !== 'closed') decodificador.close()
    trilha.stop()
    void celular.pararTela()
    void ouvinte.then((o) => o.remove())
  }
  // `stop` não avisa ninguém, e quem transmite espera este aviso para encerrar.
  const ouvinte = celular.addListener('telaParou', () => trilha.dispatchEvent(new Event('ended')))
  return { tela: new MediaStream([trilha]), parar }
}
