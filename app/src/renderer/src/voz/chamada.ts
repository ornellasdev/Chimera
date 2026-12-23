import type {
  ApiDaVoz,
  AvisoDaVoz,
  FaixaDePessoa,
  PessoaNaVoz,
  ResultadoDaVoz,
  Sala,
  TipoDeFaixa
} from '../../../compartilhado/api'
import { ajustarOpus, OPUS_DA_VOZ, OPUS_DO_SOM, TAXAS } from './sdp'

const SINAL_MS = 60_000
const ESPERA_CONEXAO_MS = 15_000
const ESPERA_CAMINHOS_MS = 1_500
/** Uma queda curta de internet volta sozinha. */
const TOLERANCIA_MS = 6_000
const TENTATIVAS = 6
const TOQUE_MS = 45_000
/** O amigo que caiu tem este tempo para voltar antes de a chamada terminar. */
const DESPEDIDA_MS = 12_000
const MEDIR_MS = 200
/** Volume, de 0 a 1, a partir do qual a pessoa conta como falando. */
const FALA = 0.015
const REPETIR_MS = 2_500

export interface SalaAberta {
  onde: Sala
  nome: string
  /** O servidor da sala. */
  detalhe?: string
  /** Id do servidor, para voltar à sala pela tela dele. */
  servidor?: string
}

export interface EstadoDaChamada {
  situacao: 'parada' | 'entrando' | 'conectada' | 'voltando'
  sala: SalaAberta | null
  pessoas: PessoaNaVoz[]
  mudo: boolean
  surdo: boolean
  semMicrofone: boolean
  falando: ReadonlySet<string>
  /** Telas que a pessoa está vendo, pela pessoa que transmite. */
  telas: ReadonlyMap<string, MediaStream | null>
  /** A própria tela, enquanto ela é transmitida. */
  minhaTela: MediaStream | null
}

const PARADA: Omit<EstadoDaChamada, 'mudo' | 'surdo'> = {
  situacao: 'parada',
  sala: null,
  pessoas: [],
  semMicrofone: false,
  falando: new Set(),
  telas: new Map(),
  minhaTela: null
}

interface Recebida extends FaixaDePessoa {
  /** A entrada da pessoa na sala, que muda quando ela reconecta. */
  entrou: number
  trilha?: MediaStreamTrack
  som?: HTMLAudioElement
}

/** A ligação com a Cloudflare. Quando ela cai, outra começa do zero. */
interface Conexao {
  pc: RTCPeerConnection
  bilhete: string
  recebidas: Map<string, Recebida>
  /** Os `mid` da própria tela. */
  tela: RTCRtpTransceiver[]
}

interface Opcoes {
  api: ApiDaVoz
  aoFalhar(erro: string): void
  /** Entrou em uma sala, ou saiu dela. A chamada espera, porque no celular a pessoa responde às permissões. */
  aoMudarSala?(sala: SalaAberta | null): Promise<void> | void
}

class Recusa extends Error {}

const mesmaSala = (a: Sala, b: Sala) =>
  'canal' in a ? 'canal' in b && a.canal === b.canal : 'amigo' in b && a.amigo === b.amigo
const esperar = (ms: number) => new Promise<void>((pronto) => setTimeout(pronto, ms))

/** Quem não tem microfone também entra, com uma trilha muda no lugar dele. */
function criarSilencio(): MediaStream {
  return new AudioContext().createMediaStreamDestination().stream
}

/** A chamada aberta neste aparelho. Só existe uma por vez, e ela continua ao trocar de tela. */
export class Chamada {
  estado: EstadoDaChamada = { ...PARADA, mudo: false, surdo: false }
  private readonly ouvintes = new Set<() => void>()
  /** Muda ao entrar e ao sair, para o que ficou para trás não valer. */
  private vez = 0
  private conexao: Conexao | null = null
  private microfone: MediaStream | null = null
  private quando = 0
  /** O WebRTC só aceita uma negociação por vez. */
  private fila: Promise<unknown> = Promise.resolve()
  private readonly assistindo = new Set<string>()
  private sinal: ReturnType<typeof setInterval> | undefined
  private medidor: ReturnType<typeof setInterval> | undefined
  private fim: ReturnType<typeof setTimeout> | undefined
  private queda: ReturnType<typeof setTimeout> | undefined
  private repetir: ReturnType<typeof setTimeout> | undefined
  private teveGente = false
  /** Desliga o que a captura da tela ligou. */
  private aoPararTela: (() => void) | undefined

  constructor(private readonly opcoes: Opcoes) {}

  readonly ouvir = (avisar: () => void) => {
    this.ouvintes.add(avisar)
    return () => void this.ouvintes.delete(avisar)
  }
  readonly ver = () => this.estado

  estaEm(sala: Sala): boolean {
    return this.estado.sala !== null && mesmaSala(this.estado.sala.onde, sala)
  }

  async entrar(sala: SalaAberta): Promise<void> {
    if (this.estaEm(sala.onde)) return
    const { mudo, surdo } = this.estado
    await this.sair()
    const vez = ++this.vez
    this.mudar({ ...PARADA, situacao: 'entrando', sala, mudo, surdo })
    try {
      await this.opcoes.aoMudarSala?.(sala)
      if (vez !== this.vez) return
      this.microfone = await this.ligarMicrofone()
      if (vez !== this.vez) return this.desligarMicrofone()
      await this.conectar(vez)
      if (vez !== this.vez) return
      this.sinal = setInterval(() => void this.manter(), SINAL_MS)
      this.medidor = setInterval(() => void this.medir(), MEDIR_MS)
      this.acompanharAmigo()
    } catch (erro) {
      if (vez !== this.vez) return
      await this.terminar(this.explicar(erro))
    }
  }

  async sair(): Promise<void> {
    if (this.estado.situacao === 'parada') return
    await this.terminar()
  }

  mudarMicrofone(mudo = !this.estado.mudo): void {
    if (this.estado.semMicrofone) return this.opcoes.aoFalhar('O Kymera não achou um microfone. Ligue um e entre de novo na chamada.')
    // Quem volta a falar também volta a ouvir.
    this.mudar({ mudo, surdo: this.estado.surdo && mudo })
    this.aplicarAparelhagem()
  }

  mudarFone(surdo = !this.estado.surdo): void {
    this.mudar({ surdo, mudo: surdo || this.estado.semMicrofone })
    this.aplicarAparelhagem()
  }

  assistir(pessoa: string): void {
    this.assistindo.add(pessoa)
    this.mostrarTelas()
    void this.sincronizar()
  }

  pararDeAssistir(pessoa: string): void {
    this.assistindo.delete(pessoa)
    this.mostrarTelas()
    void this.sincronizar()
  }

  /** Transmite a imagem, com o som se houver. Quem escolhe o que capturar é a tela. */
  async transmitir(tela: MediaStream, aoParar?: () => void): Promise<void> {
    if (this.estado.situacao !== 'conectada' || this.estado.minhaTela) {
      tela.getTracks().forEach((t) => t.stop())
      return aoParar?.()
    }
    this.aoPararTela = aoParar
    this.mudar({ minhaTela: tela })
    try {
      await this.enfileirar((conexao) => this.publicarTela(conexao, tela))
    } catch (erro) {
      this.soltarTela()
      this.opcoes.aoFalhar(this.explicar(erro))
      return
    }
    // A pessoa também pode parar pelo próprio sistema, ou fechar a janela transmitida.
    tela.getVideoTracks()[0]?.addEventListener('ended', () => {
      if (this.estado.minhaTela === tela) void this.pararTela()
    })
  }

  async pararTela(): Promise<void> {
    if (!this.estado.minhaTela) return
    this.soltarTela()
    await this.enfileirar(async (conexao) => {
      const transmissores = conexao.tela.splice(0)
      if (transmissores.length > 0) await this.fechar(conexao, transmissores, true)
    }).catch((erro) => console.error('Parar a tela:', erro))
  }

  private soltarTela(): void {
    this.estado.minhaTela?.getTracks().forEach((t) => t.stop())
    this.mudar({ minhaTela: null })
    this.aoPararTela?.()
    this.aoPararTela = undefined
  }

  receberAviso(aviso: AvisoDaVoz): void {
    const { sala } = this.estado
    if (!sala) return
    if (aviso.tipo === 'sala') {
      if (mesmaSala(aviso.sala, sala.onde)) this.receberPessoas(aviso)
    } else if (aviso.tipo === 'recusada' && 'amigo' in sala.onde && sala.onde.amigo === aviso.amigo && !this.teveGente) {
      void this.terminar(`${sala.nome} não pode atender agora.`)
    }
  }

  // Ligação

  private async conectar(vez: number): Promise<void> {
    const sala = this.estado.sala!
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }], bundlePolicy: 'max-bundle' })
    const conexao: Conexao = { pc, bilhete: '', recebidas: new Map(), tela: [] }
    try {
      const [trilha] = this.microfone!.getAudioTracks()
      trilha!.enabled = !this.estado.mudo
      const envio = pc.addTransceiver(trilha!, { direction: 'sendonly', sendEncodings: [{ maxBitrate: TAXAS.voz }] })
      pc.ontrack = ({ transceiver, track }) => this.receberTrilha(conexao, transceiver.mid, track)
      const oferta = await this.ofertar(pc)
      const { mudo, surdo } = this.estado
      const mid = envio.mid!
      const entrada = this.exigir(await this.opcoes.api.entrar(sala.onde, { oferta, mid, mudo, surdo }))
      conexao.bilhete = entrada.bilhete
      if (vez !== this.vez) throw new Recusa()
      await pc.setRemoteDescription({ type: 'answer', sdp: ajustarOpus(entrada.resposta, { [mid]: OPUS_DA_VOZ }) })
      await this.esperarConexao(pc)
      if (vez !== this.vez) throw new Recusa()
      this.conexao = conexao
      this.fila = Promise.resolve()
      pc.onconnectionstatechange = () => this.vigiar(conexao)
      this.mudar({ situacao: 'conectada' })
      this.receberPessoas(entrada)
      this.vigiar(conexao)
    } catch (erro) {
      pc.close()
      if (conexao.bilhete) void this.opcoes.api.sair(conexao.bilhete)
      throw erro
    }
  }

  private async ofertar(pc: RTCPeerConnection): Promise<string> {
    await pc.setLocalDescription(await pc.createOffer())
    return this.juntarCaminhos(pc)
  }

  /** A Cloudflare recebe os caminhos de rede junto com a descrição, sem emendas depois. */
  private async juntarCaminhos(pc: RTCPeerConnection): Promise<string> {
    if (pc.iceGatheringState !== 'complete') {
      await Promise.race([
        esperar(ESPERA_CAMINHOS_MS),
        new Promise<void>((pronto) => {
          pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && pronto())
        })
      ])
    }
    return pc.localDescription!.sdp
  }

  private esperarConexao(pc: RTCPeerConnection): Promise<void> {
    return new Promise((pronto, falhou) => {
      const conferir = () => {
        if (pc.connectionState === 'connected') pronto()
        else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') falhou(new Error(pc.connectionState))
      }
      pc.addEventListener('connectionstatechange', conferir)
      setTimeout(() => falhou(new Error('A conexão demorou demais.')), ESPERA_CONEXAO_MS)
      conferir()
    })
  }

  private vigiar(conexao: Conexao): void {
    if (conexao !== this.conexao) return
    clearTimeout(this.queda)
    const { connectionState } = conexao.pc
    if (connectionState === 'failed') void this.voltar(conexao)
    else if (connectionState === 'disconnected') this.queda = setTimeout(() => void this.voltar(conexao), TOLERANCIA_MS)
  }

  /** A ligação caiu. Entra de novo na mesma sala, com o mesmo microfone. */
  private async voltar(caida: Conexao): Promise<void> {
    if (caida !== this.conexao) return
    const { vez } = this
    this.soltarConexao()
    this.mudar({ situacao: 'voltando', falando: new Set() })
    for (let tentativa = 0; tentativa < TENTATIVAS; tentativa++) {
      try {
        await this.conectar(vez)
        // A escolha da tela continua valendo, e só a transmissão recomeça.
        const { minhaTela } = this.estado
        if (minhaTela) await this.enfileirar((nova) => this.publicarTela(nova, minhaTela)).catch(() => this.soltarTela())
        return
      } catch (erro) {
        if (vez !== this.vez) break
        if (erro instanceof Recusa) {
          await this.terminar(this.explicar(erro))
          break
        }
        console.error('Voltar à chamada:', erro)
        await esperar(1000 * 2 ** tentativa)
        if (vez !== this.vez) break
      }
    }
    if (vez === this.vez) await this.terminar('A chamada caiu. Confira a internet e entre de novo.')
  }

  private async manter(): Promise<void> {
    const { conexao } = this
    if (!conexao) return
    const { mudo, surdo } = this.estado
    const resultado = await this.opcoes.api.manter(conexao.bilhete, { mudo, surdo })
    if (conexao !== this.conexao) return
    if (resultado.ok) this.receberPessoas(resultado)
    // Sem internet por um minuto, a própria ligação avisa que caiu.
    else if (resultado.acabou) await this.terminar(resultado.erro)
  }

  private async terminar(motivo?: string): Promise<void> {
    this.vez++
    clearInterval(this.sinal)
    clearInterval(this.medidor)
    clearTimeout(this.fim)
    const bilhete = this.conexao?.bilhete
    this.soltarConexao()
    this.desligarMicrofone()
    this.assistindo.clear()
    this.soltarTela()
    this.quando = 0
    this.teveGente = false
    this.mudar({ ...PARADA, mudo: this.estado.mudo && !this.estado.semMicrofone })
    void this.opcoes.aoMudarSala?.(null)
    if (motivo) this.opcoes.aoFalhar(motivo)
    if (bilhete) await this.opcoes.api.sair(bilhete)
  }

  private soltarConexao(): void {
    const { conexao } = this
    this.conexao = null
    clearTimeout(this.queda)
    clearTimeout(this.repetir)
    if (!conexao) return
    for (const recebida of conexao.recebidas.values()) this.calar(recebida)
    conexao.pc.close()
  }

  // Quem está na sala

  private receberPessoas({ pessoas, quando }: { pessoas: PessoaNaVoz[]; quando: number }): void {
    if (quando < this.quando) return
    this.quando = quando
    // Quem parou de transmitir não volta a aparecer sozinho.
    for (const id of this.assistindo) if (!pessoas.some((p) => p.id === id && p.tela)) this.assistindo.delete(id)
    this.mudar({ pessoas })
    this.mostrarTelas()
    this.acompanharAmigo()
    void this.sincronizar()
  }

  /** A chamada com um amigo termina se ele não atender ou for embora. */
  private acompanharAmigo(): void {
    const { sala, pessoas } = this.estado
    clearTimeout(this.fim)
    if (!sala || !('amigo' in sala.onde)) return
    if (pessoas.some((p) => !p.eu)) {
      this.teveGente = true
      return
    }
    const motivo = this.teveGente ? 'A chamada terminou.' : `${sala.nome} não atendeu.`
    this.fim = setTimeout(() => void this.terminar(motivo), this.teveGente ? DESPEDIDA_MS : TOQUE_MS)
  }

  /** Deixa o que chega igual ao que se quer receber: a voz de todos e as telas escolhidas. */
  private async sincronizar(): Promise<void> {
    clearTimeout(this.repetir)
    try {
      await this.enfileirar(async (conexao) => {
        const chave = ({ pessoa, faixa, entrou }: Recebida) => `${pessoa} ${entrou} ${faixa}`
        const queridas = this.estado.pessoas.flatMap(({ id, eu, tela, entrou }): Recebida[] => {
          if (eu) return []
          const faixas: TipoDeFaixa[] = tela && this.assistindo.has(id) ? ['voz', 'tela', 'som'] : ['voz']
          return faixas.map((faixa) => ({ pessoa: id, faixa, entrou }))
        })
        const sobrando = [...conexao.recebidas].filter(([, r]) => !queridas.some((q) => chave(q) === chave(r)))
        if (sobrando.length > 0) {
          const mids = new Set(sobrando.map(([mid]) => mid))
          for (const [mid, recebida] of sobrando) {
            this.calar(recebida)
            conexao.recebidas.delete(mid)
          }
          await this.fechar(conexao, conexao.pc.getTransceivers().filter((t) => t.mid !== null && mids.has(t.mid)), false)
        }
        const abertas = new Set([...conexao.recebidas.values()].map(chave))
        const faltando = queridas.filter((q) => !abertas.has(chave(q)))
        if (faltando.length > 0) await this.receber(conexao, faltando)
      })
    } catch (erro) {
      // Se a ligação caiu, `vigiar` cuida. Se foi só este pedido, tentar de novo resolve.
      console.error('Receber as vozes:', erro)
      this.tentarDeNovo()
    }
  }

  private tentarDeNovo(): void {
    clearTimeout(this.repetir)
    if (this.conexao) this.repetir = setTimeout(() => void this.sincronizar(), REPETIR_MS)
  }

  private async receber(conexao: Conexao, faltando: Recebida[]): Promise<void> {
    const { pc, bilhete, recebidas } = conexao
    const pedido = faltando.map(({ pessoa, faixa }) => ({ pessoa, faixa }))
    const { oferta, faixas } = this.exigir(await this.opcoes.api.ouvir(bilhete, pedido))
    for (const { mid, pessoa, faixa } of faixas) {
      const { entrou } = faltando.find((f) => f.pessoa === pessoa)!
      recebidas.set(mid, { pessoa, faixa, entrou })
    }
    if (oferta) {
      await pc.setRemoteDescription({ type: 'offer', sdp: oferta })
      const resposta = await pc.createAnswer()
      const comSom = faixas.filter((f) => f.faixa === 'som').map((f) => [f.mid, OPUS_DO_SOM])
      await pc.setLocalDescription({ type: 'answer', sdp: ajustarOpus(resposta.sdp!, Object.fromEntries(comSom)) })
      this.exigir(await this.opcoes.api.responder(bilhete, await this.juntarCaminhos(pc)))
    }
    // Quem acabou de entrar pode ainda não estar enviando. Nem toda tela tem som.
    const chegou = (f: Recebida) => faixas.some((r) => r.pessoa === f.pessoa && r.faixa === f.faixa)
    if (faltando.some((f) => f.faixa !== 'som' && !chegou(f))) this.tentarDeNovo()
  }

  private async publicarTela(conexao: Conexao, tela: MediaStream): Promise<void> {
    const { pc, bilhete } = conexao
    const [imagem] = tela.getVideoTracks()
    const [som] = tela.getAudioTracks()
    imagem!.contentHint = 'motion'
    const envios = [pc.addTransceiver(imagem!, { direction: 'sendonly', sendEncodings: [{ maxBitrate: TAXAS.tela, maxFramerate: 30 }] })]
    if (som) {
      som.contentHint = 'music'
      envios.push(pc.addTransceiver(som, { direction: 'sendonly', sendEncodings: [{ maxBitrate: TAXAS.som }] }))
    }
    try {
      const oferta = await this.ofertar(pc)
      const [mid, midDoSom = null] = envios.map((e) => e.mid!)
      const { resposta } = this.exigir(await this.opcoes.api.transmitir(bilhete, { oferta, mid: mid!, midDoSom }))
      await pc.setRemoteDescription({
        type: 'answer',
        sdp: midDoSom === null ? resposta : ajustarOpus(resposta, { [midDoSom]: OPUS_DO_SOM })
      })
      conexao.tela = envios
    } catch (erro) {
      for (const envio of envios) envio.stop()
      if (pc.signalingState === 'have-local-offer') await pc.setLocalDescription({ type: 'rollback' }).catch(() => {})
      throw erro
    }
  }

  private async fechar({ pc, bilhete }: Conexao, transmissores: RTCRtpTransceiver[], tela: boolean): Promise<void> {
    const mids = transmissores.map((t) => t.mid!)
    for (const t of transmissores) t.stop()
    const oferta = await this.ofertar(pc)
    const resultado = await this.opcoes.api.fechar(bilhete, { oferta, mids, tela })
    if (resultado.ok && resultado.resposta) return pc.setRemoteDescription({ type: 'answer', sdp: resultado.resposta })
    await pc.setLocalDescription({ type: 'rollback' })
    this.exigir(resultado)
  }

  /** Uma negociação de cada vez, e só na ligação que está valendo. */
  private enfileirar(fazer: (conexao: Conexao) => Promise<void>): Promise<void> {
    const { conexao } = this
    if (!conexao) return Promise.resolve()
    const tarefa = this.fila.then(() => (conexao === this.conexao ? fazer(conexao) : undefined))
    this.fila = tarefa.catch(() => {})
    return tarefa
  }

  // Som e imagem

  private receberTrilha(conexao: Conexao, mid: string | null, trilha: MediaStreamTrack): void {
    const recebida = mid === null ? undefined : conexao.recebidas.get(mid)
    if (!recebida) return
    recebida.trilha = trilha
    if (recebida.faixa === 'tela') return this.mostrarTelas()
    const som = new Audio()
    som.srcObject = new MediaStream([trilha])
    som.muted = this.estado.surdo
    recebida.som = som
    void som.play().catch((erro) => console.error('Som:', erro))
  }

  private calar({ som }: Recebida): void {
    if (!som) return
    som.pause()
    som.srcObject = null
  }

  private mostrarTelas(): void {
    const { telas } = this.estado
    const novas = new Map<string, MediaStream | null>()
    for (const pessoa of this.assistindo) {
      const recebida = [...(this.conexao?.recebidas.values() ?? [])].find((r) => r.pessoa === pessoa && r.faixa === 'tela')
      const antes = telas.get(pessoa)
      const mesma = antes && antes.getVideoTracks()[0] === recebida?.trilha
      novas.set(pessoa, mesma ? antes : recebida?.trilha ? new MediaStream([recebida.trilha]) : null)
    }
    this.mudar({ telas: novas })
  }

  private async ligarMicrofone(): Promise<MediaStream> {
    try {
      const microfone = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      })
      return microfone
    } catch (erro) {
      console.error('Microfone:', erro)
      const negado = erro instanceof DOMException && erro.name === 'NotAllowedError'
      this.opcoes.aoFalhar(
        negado
          ? 'O Kymera não tem permissão para usar o microfone. Você ouve, mas ninguém ouve você.'
          : 'O Kymera não achou um microfone. Você ouve, mas ninguém ouve você.'
      )
      this.mudar({ semMicrofone: true, mudo: true })
      return criarSilencio()
    }
  }

  private desligarMicrofone(): void {
    this.microfone?.getTracks().forEach((t) => t.stop())
    this.microfone = null
  }

  private aplicarAparelhagem(): void {
    const { mudo, surdo } = this.estado
    for (const trilha of this.microfone?.getAudioTracks() ?? []) trilha.enabled = !mudo
    for (const { som } of this.conexao?.recebidas.values() ?? []) if (som) som.muted = surdo
    // A própria linha muda na hora, sem esperar o servidor.
    this.mudar({ pessoas: this.estado.pessoas.map((p) => (p.eu ? { ...p, mudo, surdo } : p)) })
    void this.manter()
  }

  private async medir(): Promise<void> {
    const { conexao } = this
    if (!conexao) return
    const falando = new Set<string>()
    for (const receptor of conexao.pc.getReceivers()) {
      const nivel = receptor.getSynchronizationSources()[0]?.audioLevel ?? 0
      if (nivel < FALA) continue
      for (const r of conexao.recebidas.values()) if (r.faixa === 'voz' && r.trilha === receptor.track) falando.add(r.pessoa)
    }
    const eu = this.estado.pessoas.find((p) => p.eu)
    if (eu && !this.estado.mudo) {
      const envio = conexao.pc.getSenders().find((s) => s.track && s.track === this.microfone?.getAudioTracks()[0])
      for (const dado of (await envio?.getStats())?.values() ?? []) {
        if (dado.type === 'media-source' && dado.audioLevel >= FALA) falando.add(eu.id)
      }
    }
    const antes = this.estado.falando
    if (conexao !== this.conexao || (falando.size === antes.size && [...falando].every((id) => antes.has(id)))) return
    this.mudar({ falando })
  }

  // Miudezas

  private exigir<T>(resultado: ResultadoDaVoz<T>): { ok: true } & T {
    if (resultado.ok) return resultado
    throw resultado.acabou ? new Recusa(resultado.erro) : new Error(resultado.erro)
  }

  private explicar(erro: unknown): string {
    if (erro instanceof Recusa) return erro.message
    console.error('Chamada:', erro)
    return 'Não foi possível fazer a ligação. Confira a internet e tente de novo.'
  }

  private mudar(mudanca: Partial<EstadoDaChamada>): void {
    this.estado = { ...this.estado, ...mudanca }
    for (const avisar of this.ouvintes) avisar()
  }
}
