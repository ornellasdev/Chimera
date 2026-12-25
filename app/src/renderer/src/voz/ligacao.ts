import type { Rele, Sinal } from '../../../compartilhado/api'
import { usarSaida } from './aparelhos'
import { DA_CAMERA, lerQualidade, limitesDoEnvio, medir, SEM_LIMITE, type Leitura, type Medida, type Qualidade } from './qualidade'
import { ajustarOpus, ocultarIp, OPUS_DA_VOZ, OPUS_DO_SOM, TAXAS } from './sdp'
import type { Volumes } from './volumes'
import { t } from '../../../compartilhado/idioma'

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
/** A câmera ficou por último porque o Kymera até a 0.24.0 só aceita as três primeiras. */
const FAIXAS = ['audio', 'video', 'audio', 'video'] as const
const [VOZ, TELA, SOM, CAMERA] = [0, 1, 2, 3] as const
const FAIXAS_SEM_CAMERA = 3
const OPUS = [OPUS_DA_VOZ, null, OPUS_DO_SOM]

export interface OpcoesDaLigacao {
  rele: Rele | null
  /** O IP não pode chegar à outra pessoa: só vale o caminho pelo servidor no meio. */
  oculto: boolean
  microfone: MediaStreamTrack
  /** O aplicativo da outra pessoa mostra a câmera à parte da tela. Só importa para quem chama. */
  comCamera: boolean
  sinalizar(sinal: Sinal): Promise<unknown>
  /** Conectou, caiu, ou a pessoa quis ver a tela ou a câmera. */
  aoMudar(): void
  /** A outra pessoa tocou um efeito sonoro. */
  aoTocarEfeito(id: unknown): void
  aoDesistir(motivo: 'rele' | 'rede'): void
}

interface Conexao {
  pc: RTCPeerConnection
  vez: string
  /** A voz, a tela, o som dela e a câmera, sempre nesta ordem. Existem desde o começo, para nada ser combinado de novo. */
  faixas: RTCRtpTransceiver[]
}

/** O que passa de um lado para o outro, e com que qualidade. Nulo não passa. */
export interface Imagens {
  tela: Qualidade | null
  camera: Qualidade | null
}

/** O que sai daqui para todos. */
export interface Envio {
  tela: MediaStream | null
  camera: MediaStream | null
  /** O limite que a pessoa escolheu para a própria tela. */
  minha: Qualidade
  quantosVeem: { tela: number; camera: number }
}

/** A conexão direta com uma pessoa da chamada. Quem entrou por último chama, e tenta de novo quando ela cai. */
export class Ligacao {
  ligada = false
  jaLigou = false
  /** O que a outra pessoa quer ver daqui. */
  quer: Imagens = { tela: null, camera: null }
  /** A tela da outra pessoa vem com som. As versões até a 0.24.0 não dizem. */
  telaComSom = true
  private somContado: boolean | null = null
  private pedida: Qualidade = SEM_LIMITE
  private conexao: Conexao | null = null
  private canal: RTCDataChannel | null = null
  /** O que foi pedido à outra pessoa. */
  private meuPedido: Imagens = { tela: null, camera: null }
  private saida: Envio = { tela: null, camera: null, minha: SEM_LIMITE, quantosVeem: { tela: 1, camera: 1 } }
  /** O lado menor do que é capturado aqui. Muda quando a janela ou o celular mudam de forma. */
  private fonte: number | null = null
  private leituras: { envio: Leitura | null; chegada: Leitura | null } = { envio: null, chegada: null }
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
    await this.conexao?.faixas[VOZ]?.sender.replaceTrack(microfone)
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

  /** Pede ou dispensa as imagens da outra pessoa. */
  ver(pedido: Imagens): void {
    if (JSON.stringify(pedido) === JSON.stringify(this.meuPedido)) return
    this.meuPedido = pedido
    if (this.canal?.readyState === 'open') this.pedir(this.canal)
  }

  /** As versões até a 0.28.0 não conhecem os efeitos, e deixam passar. */
  tocarEfeito(id: string): void {
    if (this.canal?.readyState === 'open') this.canal.send(JSON.stringify({ efeito: id }))
  }

  private pedir(canal: RTCDataChannel): void {
    const { tela, camera } = this.meuPedido
    canal.send(JSON.stringify({ camera }))
    // Até a 0.22.0, o Kymera só entende `ver` sozinho, e por último.
    if (tela) canal.send(JSON.stringify({ qualidade: tela }))
    canal.send(JSON.stringify({ ver: tela !== null }))
  }

  /** As imagens que chegam da outra pessoa. */
  get tela(): MediaStreamTrack | null {
    return this.chegando(TELA)
  }
  get camera(): MediaStreamTrack | null {
    return this.chegando(CAMERA)
  }
  private chegando(faixa: number): MediaStreamTrack | null {
    return this.ligada ? (this.conexao!.faixas[faixa]?.receiver.track ?? null) : null
  }

  /** O volume da voz que chega, de 0 a 1. */
  get volume(): number {
    return this.conexao?.faixas[VOZ]?.receiver.getSynchronizationSources()[0]?.audioLevel ?? 0
  }

  /** A tela que sai daqui e a que chega, com a qualidade de agora, e o tempo de ida e volta em milissegundos. */
  async medir(): Promise<{ envio: Medida | null; chegada: Medida | null; atraso: number | null }> {
    const { conexao, leituras } = this
    const nada = { envio: null, chegada: null, atraso: null }
    if (!conexao || !this.ligada) return nada
    const { mid, sender } = conexao.faixas[TELA]!
    const agora: typeof leituras = { envio: null, chegada: null }
    let atraso: number | null = null
    const dados = await conexao.pc.getStats()
    for (const d of dados.values()) {
      if (d.type === 'candidate-pair' && d.nominated && d.currentRoundTripTime !== undefined) atraso = Math.round(d.currentRoundTripTime * 1000)
      if (d.mid !== mid) continue
      if (d.type === 'inbound-rtp' && this.meuPedido.tela) agora.chegada = ler(d, d.bytesReceived)
      if (d.type === 'outbound-rtp' && sender.track) {
        agora.envio = ler(d, d.bytesSent)
        const { width, height } = dados.get(d.mediaSourceId) ?? {}
        if (width) this.mudarFonte(Math.min(width, height))
      }
    }
    if (conexao !== this.conexao) return nada
    this.leituras = agora
    return {
      envio: agora.envio && medir(leituras.envio, agora.envio),
      chegada: agora.chegada && medir(leituras.chegada, agora.chegada),
      atraso
    }
  }

  private mudarFonte(fonte: number): void {
    if (fonte === this.fonte) return
    this.fonte = fonte
    void this.enviar(this.saida)
  }

  /** Troca o que é enviado, sem combinar nada de novo com a outra pessoa. Vale o último pedido. */
  enviar(saida: Envio): Promise<void> {
    this.saida = saida
    this.envio = this.envio.then(() => this.trocarEnvio()).catch((erro) => console.error('Enviar a imagem:', erro))
    return this.envio
  }

  private async trocarEnvio(): Promise<void> {
    const { conexao, saida, quer } = this
    if (!conexao || !this.ligada) return
    const [imagem, som, rosto] = [conexao.faixas[TELA]!.sender, conexao.faixas[SOM]!.sender, conexao.faixas[CAMERA]?.sender]
    const { minha, quantosVeem } = saida
    const tela = quer.tela ? saida.tela : null
    const [trilha = null] = tela?.getVideoTracks() ?? []
    const [trilhaDoSom = null] = tela?.getAudioTracks() ?? []
    if (imagem.track !== trilha) this.fonte = null
    if (trilha && quer.tela) {
      const limites = { minha, pedida: quer.tela, fonte: this.fonte ?? ladoMenor(trilha), quantosVeem: quantosVeem.tela }
      await limitar(imagem, limitesDoEnvio(limites))
      this.contarSom(trilhaDoSom !== null)
    }
    if (imagem.track !== trilha) await imagem.replaceTrack(trilha)
    if (som.track !== trilhaDoSom) await som.replaceTrack(trilhaDoSom)
    if (!rosto) return
    const [camera = null] = (quer.camera && saida.camera?.getVideoTracks()) || []
    if (camera && quer.camera) {
      const limites = { minha: DA_CAMERA, pedida: quer.camera, fonte: ladoMenor(camera), quantosVeem: quantosVeem.camera, de: 'camera' as const }
      await limitar(rosto, limitesDoEnvio(limites))
    }
    if (rosto.track !== camera) await rosto.replaceTrack(camera)
  }

  /** Sem som na tela, quem assiste não precisa procurar o volume. */
  private contarSom(som: boolean): void {
    if (som === this.somContado || this.canal?.readyState !== 'open') return
    this.somContado = som
    this.canal.send(JSON.stringify({ som }))
  }

  /** A voz e o som da tela dela, de 0 a 1. */
  ajustarVolume({ voz, tela }: Volumes): void {
    this.sons[0]!.volume = voz
    this.sons[1]!.volume = tela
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
    this.quer = { tela: null, camera: null }
    this.pedida = SEM_LIMITE
    this.telaComSom = true
    this.somContado = null
    this.fonte = null
    this.leituras = { envio: null, chegada: null }
    for (const som of this.sons) {
      som.pause()
      som.srcObject = null
    }
    conexao?.pc.close()
  }

  private abrir(vez: string): Conexao {
    this.soltar()
    const { rele, oculto } = this.opcoes
    if (oculto && !rele) throw new Error(t('Falta o servidor que oculta o IP.'))
    const pc = new RTCPeerConnection({
      iceServers: [...(oculto ? [] : [STUN]), ...(rele ? [rele] : [])],
      iceTransportPolicy: oculto ? 'relay' : 'all',
      bundlePolicy: 'max-bundle'
    })
    const conexao: Conexao = { pc, vez, faixas: [] }
    this.conexao = conexao
    const canal = pc.createDataChannel('kymera', { negotiated: true, id: 0 })
    this.canal = canal
    canal.onopen = () => this.pedir(canal)
    canal.onmessage = ({ data }) => {
      if (conexao !== this.conexao) return
      const pedido = lerPedido(data)
      if ('efeito' in pedido) return this.opcoes.aoTocarEfeito(pedido.efeito)
      if ('som' in pedido) this.telaComSom = pedido.som !== false
      if ('camera' in pedido) this.quer = { ...this.quer, camera: pedido.camera ? lerQualidade(pedido.camera) : null }
      if ('qualidade' in pedido) this.pedida = lerQualidade(pedido.qualidade)
      if ('ver' in pedido) this.quer = { ...this.quer, tela: pedido.ver === true ? this.pedida : null }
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
      const tipos = this.opcoes.comCamera ? FAIXAS : FAIXAS.slice(0, FAIXAS_SEM_CAMERA)
      conexao.faixas = tipos.map((tipo) => pc.addTransceiver(tipo, { direction: 'sendrecv' }))
      await conexao.faixas[VOZ]!.sender.replaceTrack(this.microfone)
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
    if (faixas.length < FAIXAS_SEM_CAMERA || faixas.length > FAIXAS.length || faixas.some((f, i) => f.receiver.track.kind !== FAIXAS[i])) {
      throw new Error(t('A oferta não é do Kymera.'))
    }
    conexao.faixas = faixas
    for (const faixa of faixas) faixa.direction = 'sendrecv'
    await faixas[VOZ]!.sender.replaceTrack(this.microfone)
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
      void limitar(conexao.faixas[VOZ]!.sender, { maxBitrate: TAXAS.voz })
      void limitar(conexao.faixas[SOM]!.sender, { maxBitrate: TAXAS.som })
      this.tocar(conexao)
      this.opcoes.aoMudar()
    } else if (connectionState === 'failed') this.cair(conexao)
    else if (connectionState === 'disconnected') {
      clearTimeout(this.relogio)
      this.relogio = setTimeout(() => this.cair(conexao), TOLERANCIA_MS)
    }
  }

  private tocar({ faixas }: Conexao): void {
    for (const [i, faixa] of [faixas[VOZ]!, faixas[SOM]!].entries()) {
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

/** O que a outra pessoa pediu. Uma versão mais nova pode pedir algo que esta não conhece. */
function lerPedido(texto: unknown): { ver?: unknown; qualidade?: unknown; camera?: unknown; som?: unknown; efeito?: unknown } {
  try {
    const pedido: unknown = JSON.parse(String(texto))
    return typeof pedido === 'object' && pedido !== null ? pedido : {}
  } catch {
    return {}
  }
}

function ladoMenor(trilha: MediaStreamTrack): number | null {
  const { width, height } = trilha.getSettings()
  return width && height ? Math.min(width, height) : null
}

const ler = (dados: Record<string, any>, bytes: number): Leitura => ({
  largura: dados.frameWidth ?? 0,
  altura: dados.frameHeight ?? 0,
  quadros: dados.framesPerSecond ?? 0,
  bytes,
  quando: dados.timestamp,
  limite: dados.qualityLimitationReason
})

type Limite = Pick<RTCRtpEncodingParameters, 'maxBitrate' | 'maxFramerate' | 'scaleResolutionDownBy'>

async function limitar(envio: RTCRtpSender, limite: Limite): Promise<void> {
  const parametros = envio.getParameters()
  const [cota] = parametros.encodings
  if (!cota || Object.entries(limite).every(([nome, valor]) => cota[nome as keyof Limite] === valor)) return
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
