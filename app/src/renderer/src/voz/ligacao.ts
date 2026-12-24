import type { Rele, Sinal } from '../../../compartilhado/api'
import { usarSaida } from './aparelhos'
import { ajustarOpus, ocultarIp, OPUS_DA_VOZ, OPUS_DO_SOM, TAXAS } from './sdp'

const STUN = { urls: 'stun:stun.cloudflare.com:3478' }
/** Até aqui se espera pelos caminhos de rede. O servidor no meio pode estar longe. */
const ESPERA_CAMINHOS_MS = { direta: 2_500, oculta: 6_000 }
/** Com o IP oculto, um caminho basta. Os outros têm só mais este tempo para aparecer. */
const FOLGA_DO_RELE_MS = 500
/** Entre a oferta e a conexão pronta. */
const ESPERA_CONEXAO_MS = 10_000
/** Uma queda curta de internet volta sozinha. */
const TOLERANCIA_MS = 6_000
const PAUSA_MAXIMA_MS = 30_000
/** Depois destas tentativas, a pessoa é avisada. Elas continuam. */
const TENTATIVAS_CALADAS = 3
const FAIXAS = ['audio', 'video', 'audio'] as const
const OPUS = [OPUS_DA_VOZ, null, OPUS_DO_SOM]

export interface OpcoesDaLigacao {
  rele: Rele | null
  /** O IP não pode chegar à outra pessoa: só vale o caminho pelo servidor no meio. */
  oculto: boolean
  microfone: MediaStreamTrack
  sinalizar(sinal: Sinal): Promise<unknown>
  /** Conectou, caiu, ou a pessoa quis ver a tela. */
  aoMudar(): void
  aoDesistir(motivo: 'rele' | 'rede'): void
}

interface Conexao {
  pc: RTCPeerConnection
  vez: string
  /** A voz, a tela e o som dela, sempre nesta ordem. Existem desde o começo, para nada ser combinado de novo. */
  faixas: RTCRtpTransceiver[]
}

/** A conexão direta com uma pessoa da chamada. Quem entrou por último chama, e tenta de novo quando ela cai. */
export class Ligacao {
  ligada = false
  jaLigou = false
  /** A outra pessoa quer ver a tela transmitida aqui. */
  querVer = false
  private conexao: Conexao | null = null
  private canal: RTCDataChannel | null = null
  private vendo = false
  private saida: { tela: MediaStream | null; taxa: number } = { tela: null, taxa: TAXAS.tela }
  private envio: Promise<void> = Promise.resolve()
  private tentativas = 0
  private avisou = false
  private fechada = false
  private relogio: ReturnType<typeof setTimeout> | undefined
  private readonly sons = [new Audio(), new Audio()]

  private microfone: MediaStreamTrack

  constructor(
    /** A entrada dela na sala. Se mudar, a ligação é outra. */
    readonly entrou: number,
    private readonly chama: boolean,
    private readonly opcoes: OpcoesDaLigacao
  ) {
    this.microfone = opcoes.microfone
    this.trocarSaida()
    if (chama) void this.chamar()
  }

  async trocarMicrofone(microfone: MediaStreamTrack): Promise<void> {
    this.microfone = microfone
    await this.conexao?.faixas[0]?.sender.replaceTrack(microfone)
  }

  /** Passa o som para o aparelho escolhido nas Configurações. */
  trocarSaida(): void {
    for (const som of this.sons) usarSaida(som).catch((erro) => console.error('Saída de som:', erro))
  }

  async receber({ sinal, vez, sdp }: Sinal): Promise<void> {
    if ((sinal === 'oferta') === this.chama) return
    try {
      if (sinal === 'oferta') await this.responder(vez, sdp)
      else if (this.conexao?.vez === vez && this.conexao.pc.signalingState === 'have-local-offer') {
        await this.conexao.pc.setRemoteDescription({ type: 'answer', sdp })
      }
    } catch (erro) {
      console.error('Ligação:', erro)
    }
  }

  /** Pede ou dispensa a tela da outra pessoa. */
  ver(vendo: boolean): void {
    this.vendo = vendo
    if (this.canal?.readyState === 'open') this.canal.send(JSON.stringify({ ver: vendo }))
  }

  /** A imagem que chega da outra pessoa. */
  get tela(): MediaStreamTrack | null {
    return this.ligada ? this.conexao!.faixas[1]!.receiver.track : null
  }

  /** O volume da voz que chega, de 0 a 1. */
  get volume(): number {
    return this.conexao?.faixas[0]?.receiver.getSynchronizationSources()[0]?.audioLevel ?? 0
  }

  /** Troca o que é enviado, sem combinar nada de novo com a outra pessoa. Vale o último pedido. */
  enviarTela(tela: MediaStream | null, taxa: number): Promise<void> {
    this.saida = { tela, taxa }
    this.envio = this.envio.then(() => this.trocarEnvio()).catch((erro) => console.error('Enviar a tela:', erro))
    return this.envio
  }

  private async trocarEnvio(): Promise<void> {
    const [, imagem, som] = this.conexao?.faixas ?? []
    if (!imagem || !som || !this.ligada) return
    const { tela, taxa } = this.saida
    const [trilha = null] = tela?.getVideoTracks() ?? []
    const [trilhaDoSom = null] = tela?.getAudioTracks() ?? []
    if (trilha) await limitar(imagem.sender, { maxBitrate: taxa, maxFramerate: 30 })
    if (imagem.sender.track !== trilha) await imagem.sender.replaceTrack(trilha)
    if (som.sender.track !== trilhaDoSom) await som.sender.replaceTrack(trilhaDoSom)
  }

  emudecer(surdo: boolean): void {
    for (const som of this.sons) som.muted = surdo
  }

  fechar(): void {
    this.fechada = true
    this.soltar()
  }

  private soltar(): void {
    clearTimeout(this.relogio)
    const { conexao } = this
    this.conexao = null
    this.canal = null
    this.ligada = false
    this.querVer = false
    for (const som of this.sons) {
      som.pause()
      som.srcObject = null
    }
    conexao?.pc.close()
  }

  private abrir(vez: string): Conexao {
    this.soltar()
    const { rele, oculto } = this.opcoes
    if (oculto && !rele) throw new Error('Falta o servidor que oculta o IP.')
    const pc = new RTCPeerConnection({
      iceServers: [...(oculto ? [] : [STUN]), ...(rele ? [rele] : [])],
      iceTransportPolicy: oculto ? 'relay' : 'all',
      bundlePolicy: 'max-bundle'
    })
    const conexao: Conexao = { pc, vez, faixas: [] }
    this.conexao = conexao
    const canal = pc.createDataChannel('kymera', { negotiated: true, id: 0 })
    this.canal = canal
    canal.onopen = () => canal.send(JSON.stringify({ ver: this.vendo }))
    canal.onmessage = ({ data }) => {
      if (conexao !== this.conexao) return
      this.querVer = data === '{"ver":true}'
      this.opcoes.aoMudar()
    }
    // Avisa bem antes do WebRTC quando o outro lado fecha.
    canal.onclose = () => this.cair(conexao)
    pc.onconnectionstatechange = () => this.vigiar(conexao)
    this.relogio = setTimeout(() => this.cair(conexao), ESPERA_CAMINHOS_MS.oculta + ESPERA_CONEXAO_MS)
    return conexao
  }

  private async chamar(): Promise<void> {
    const conexao = this.abrir(crypto.randomUUID())
    const { pc, vez } = conexao
    try {
      conexao.faixas = FAIXAS.map((tipo) => pc.addTransceiver(tipo, { direction: 'sendrecv' }))
      await conexao.faixas[0]!.sender.replaceTrack(this.microfone)
      await this.descrever(conexao, 'oferta', vez)
    } catch (erro) {
      if (conexao !== this.conexao) return
      console.error('Ligação:', erro)
      this.cair(conexao, erro instanceof SemRele ? 'rele' : 'rede')
    }
  }

  private async responder(vez: string, sdp: string): Promise<void> {
    const conexao = this.abrir(vez)
    const { pc } = conexao
    await pc.setRemoteDescription({ type: 'offer', sdp })
    const faixas = pc.getTransceivers()
    if (faixas.length !== FAIXAS.length || faixas.some((f, i) => f.receiver.track.kind !== FAIXAS[i])) {
      throw new Error('A oferta não é do Kymera.')
    }
    conexao.faixas = faixas
    for (const faixa of faixas) faixa.direction = 'sendrecv'
    await faixas[0]!.sender.replaceTrack(this.microfone)
    try {
      await this.descrever(conexao, 'resposta', vez)
    } catch (erro) {
      // Quem chama não fica sabendo, então a pessoa é avisada daqui.
      if (conexao === this.conexao) this.cair(conexao, erro instanceof SemRele ? 'rele' : 'rede')
      throw erro
    }
  }

  /** Descreve este lado, com os caminhos de rede já dentro, e manda para o outro. */
  private async descrever(conexao: Conexao, sinal: Sinal['sinal'], vez: string): Promise<void> {
    const { pc } = conexao
    const { sdp = '', type } = sinal === 'oferta' ? await pc.createOffer() : await pc.createAnswer()
    await pc.setLocalDescription({ type, sdp: ajustarOpus(sdp, OPUS) })
    const { oculto } = this.opcoes
    await esperarCaminhos(pc, oculto)
    if (conexao !== this.conexao) return
    const pronta = oculto ? ocultarIp(pc.localDescription!.sdp) : pc.localDescription!.sdp
    if (pronta === null) throw new SemRele()
    await this.opcoes.sinalizar({ sinal, vez, sdp: pronta })
    if (conexao !== this.conexao || this.ligada) return
    clearTimeout(this.relogio)
    this.relogio = setTimeout(() => this.cair(conexao), ESPERA_CONEXAO_MS)
  }

  private vigiar(conexao: Conexao): void {
    if (conexao !== this.conexao) return
    const { connectionState } = conexao.pc
    if (connectionState === 'connected') {
      clearTimeout(this.relogio)
      this.ligada = true
      this.jaLigou = true
      this.tentativas = 0
      this.avisou = false
      void limitar(conexao.faixas[0]!.sender, { maxBitrate: TAXAS.voz })
      void limitar(conexao.faixas[2]!.sender, { maxBitrate: TAXAS.som })
      this.tocar(conexao)
      this.opcoes.aoMudar()
    } else if (connectionState === 'failed') this.cair(conexao)
    else if (connectionState === 'disconnected') {
      clearTimeout(this.relogio)
      this.relogio = setTimeout(() => this.cair(conexao), TOLERANCIA_MS)
    }
  }

  private tocar({ faixas }: Conexao): void {
    for (const [i, faixa] of [faixas[0]!, faixas[2]!].entries()) {
      const som = this.sons[i]!
      if (som.srcObject) continue
      som.srcObject = new MediaStream([faixa.receiver.track])
      som.play().catch((erro) => erro.name === 'AbortError' || console.error('Som:', erro))
    }
  }

  /** A conexão caiu ou não chegou a existir. Quem chama tenta de novo, e o outro lado espera a oferta. */
  private cair(conexao: Conexao, motivo: 'rele' | 'rede' = 'rede'): void {
    if (conexao !== this.conexao) return
    this.soltar()
    this.opcoes.aoMudar()
    if (this.fechada) return
    this.tentativas++
    if (!this.avisou && (motivo === 'rele' || this.tentativas >= TENTATIVAS_CALADAS)) {
      this.avisou = true
      this.opcoes.aoDesistir(motivo)
    }
    if (this.chama) this.relogio = setTimeout(() => void this.chamar(), Math.min(500 * 2 ** this.tentativas, PAUSA_MAXIMA_MS))
  }
}

class SemRele extends Error {}

async function limitar(envio: RTCRtpSender, limite: Pick<RTCRtpEncodingParameters, 'maxBitrate' | 'maxFramerate'>): Promise<void> {
  const parametros = envio.getParameters()
  const [cota] = parametros.encodings
  if (!cota || cota.maxBitrate === limite.maxBitrate) return
  Object.assign(cota, limite)
  await envio.setParameters(parametros).catch((erro) => console.error('Limite de envio:', erro))
}

function esperarCaminhos(pc: RTCPeerConnection, oculto: boolean): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise((pronto) => {
    setTimeout(pronto, oculto ? ESPERA_CAMINHOS_MS.oculta : ESPERA_CAMINHOS_MS.direta)
    if (oculto) pc.addEventListener('icecandidate', ({ candidate }) => candidate && setTimeout(pronto, FOLGA_DO_RELE_MS))
    pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && pronto())
  })
}
