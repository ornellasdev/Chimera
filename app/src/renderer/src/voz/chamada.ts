import type { ApiDaVoz, AvisoDaVoz, PessoaNaVoz, Rele, ResultadoDaVoz, Sala, SinalRecebido } from '../../../compartilhado/api'
import { abrirCamera, abrirMicrofone, criarMedidor, explicarFalha } from './aparelhos'
import { acharEfeito, tocarEfeito, type Efeito } from './efeitos'
import { Ligacao } from './ligacao'
import { ateOLiberado, guardarQualidade, pedidoDeCaptura, qualidadeEscolhida, type Limite, type Qualidade, type QualidadeFixa } from './qualidade'
import { mudarVista, qualidadeDasCameras, qualidadeNaVista, SEM_VISTA, type Modo, type Vista } from './vistas'
import { guardarVolumes, lerVolumes, VOLUME_CHEIO, type Volumes } from './volumes'
import { t } from '../../../compartilhado/idioma'

const SINAL_MS = 60_000
const TOQUE_MS = 45_000
/** O amigo que caiu tem este tempo para voltar antes de a chamada terminar. */
const DESPEDIDA_MS = 12_000
const MEDIR_MS = 200
const MEDIR_IMAGEM_MS = 1_000
/** Sem nenhuma imagem, a conexão é medida só a cada tantas vezes. */
const MEDIR_SEM_IMAGEM = 5
/** Volume, de 0 a 1, a partir do qual a pessoa conta como falando. */
const FALA = 0.015
/** Entre um efeito e o próximo da mesma pessoa. A rede pode juntar os dois, então quem ouve aceita menos. */
const PAUSA_DO_EFEITO_MS = { minha: 700, dosOutros: 350 }
/** Por quanto tempo a sala mostra quem tocou o efeito. */
const EFEITO_NA_TELA_MS = 2_500

export interface SalaAberta {
  onde: Sala
  nome: string
  /** O servidor da sala. */
  detalhe?: string
  /** Id do servidor, para voltar à sala pela tela dele. */
  servidor?: string
}

export interface EstadoDaChamada extends Vista {
  situacao: 'parada' | 'entrando' | 'conectada' | 'voltando'
  sala: SalaAberta | null
  pessoas: PessoaNaVoz[]
  mudo: boolean
  surdo: boolean
  semMicrofone: boolean
  falando: ReadonlySet<string>
  /** Quem está na sala, mas ainda sem conexão com este aparelho. */
  ligando: ReadonlySet<string>
  /** Dos que estão sem conexão, quem já teve uma nesta chamada. */
  caidas: ReadonlySet<string>
  /** O efeito que cada pessoa acabou de tocar. */
  efeitos: ReadonlyMap<string, Efeito>
  /** Quando a pessoa entrou, em milissegundos. */
  desde: number | null
  /** O tempo médio de ida e volta até as outras pessoas, em milissegundos. */
  atraso: number | null
  /** As transmissões que chegam, pela pessoa que transmite. Nula enquanto a imagem não vem. */
  telas: ReadonlyMap<string, MediaStream | null>
  /** Transmissões sem som nenhum. */
  telasMudas: ReadonlySet<string>
  /** As câmeras que chegam. */
  cameras: ReadonlyMap<string, MediaStream>
  /** A própria tela e a própria câmera, enquanto elas são transmitidas. */
  minhaTela: MediaStream | null
  minhaCamera: MediaStream | null
  /** Os volumes que a pessoa mudou. */
  volumes: ReadonlyMap<string, Volumes>
  /** A que a pessoa escolheu para a própria tela. */
  qualidade: QualidadeFixa
  /** O que ela pediu a cada pessoa que transmite. */
  pedidas: ReadonlyMap<string, Qualidade>
  /** Quem está vendo a própria tela, e o que segura a qualidade para cada um. */
  enviando: ReadonlyMap<string, Limite | null>
}

const NENHUMA = new Map<string, never>()
const PARADA: Omit<EstadoDaChamada, 'mudo' | 'surdo' | 'qualidade' | 'volumes'> = {
  ...SEM_VISTA,
  situacao: 'parada',
  sala: null,
  pessoas: [],
  semMicrofone: false,
  falando: new Set(),
  ligando: new Set(),
  caidas: new Set(),
  efeitos: NENHUMA,
  desde: null,
  atraso: null,
  telas: NENHUMA,
  telasMudas: new Set(),
  cameras: NENHUMA,
  minhaTela: null,
  minhaCamera: null,
  pedidas: NENHUMA,
  enviando: NENHUMA
}

/** A entrada deste aparelho na sala. */
interface Entrada {
  bilhete: string
  rele: Rele | null
  oculto: boolean
  /** Muda a cada entrada, e diz quem chama quem. */
  entrou: number
  eu: string
}

interface Opcoes {
  api: ApiDaVoz
  /** Diz, a cada entrada, se os outros não podem ver o IP deste aparelho. */
  ocultarIp(): boolean
  aoFalhar(erro: string): void
  /** Entrou em uma sala, ou saiu dela. A chamada espera, porque no celular a pessoa responde às permissões. */
  aoMudarSala?(sala: SalaAberta | null): Promise<void> | void
}

interface OpcoesDaTela {
  /** Desliga o que a captura ligou. */
  aoParar?: () => void
  /** Muda o tamanho e os quadros da captura, quando não é o navegador que a faz. */
  aoMudarCaptura?: (qualidade: QualidadeFixa) => void
}

class Recusa extends Error {}

const soltar = (captura: MediaStream | null) => captura?.getTracks().forEach((t) => t.stop())
/** O mesmo vídeo de antes, se a trilha não mudou, para a imagem não piscar. */
const comTrilha = (antes: MediaStream | null | undefined, trilha: MediaStreamTrack) =>
  antes?.getVideoTracks()[0] === trilha ? antes : new MediaStream([trilha])

const mesmaSala = (a: Sala, b: Sala) =>
  'canal' in a ? 'canal' in b && a.canal === b.canal : 'amigo' in b && a.amigo === b.amigo

/** Quem não tem microfone também entra, com uma trilha muda no lugar dele. */
function criarSilencio(): { stream: MediaStream; fechar: () => void } {
  const contexto = new AudioContext()
  return {
    stream: contexto.createMediaStreamDestination().stream,
    fechar: () => void contexto.close().catch(() => {})
  }
}

/** A chamada aberta neste aparelho. Só existe uma por vez, e ela continua ao trocar de tela. */
export class Chamada {
  estado: EstadoDaChamada
  private readonly ouvintes = new Set<() => void>()
  /** Muda ao entrar e ao sair, para o que ficou para trás não valer. */
  private vez = 0
  private entrada: Entrada | null = null
  /** Uma conexão com cada pessoa da sala. */
  private readonly ligacoes = new Map<string, Ligacao>()
  private microfone: MediaStream | null = null
  /** Mede o próprio microfone aqui, para a pessoa ver que ele funciona mesmo sozinha na sala. */
  private medidorDoMicrofone: ReturnType<typeof criarMedidor> | null = null
  /** Muda a cada troca de aparelho, para valer a última. */
  private troca = 0
  private trocaCamera = 0
  private silencio: (() => void) | null = null
  private quando = 0
  /** O servidor recebe uma situação de cada vez, para a última valer. */
  private fila: Promise<unknown> = Promise.resolve()
  /** A sala está aberta na tela, e as câmeras podem chegar. */
  private olhando = false
  private sinal: ReturnType<typeof setInterval> | undefined
  private medidor: ReturnType<typeof setInterval> | undefined
  private medidorDaImagem: ReturnType<typeof setInterval> | undefined
  private medidas = 0
  private fim: ReturnType<typeof setTimeout> | undefined
  private teveGente = false
  /** Desliga o que a captura da tela ligou. */
  private aoPararTela: (() => void) | undefined
  private aoMudarCaptura: ((qualidade: QualidadeFixa) => void) | undefined
  private abrindoCamera = false
  /** Quando cada pessoa tocou o último efeito. */
  private readonly ultimoEfeito = new Map<string, number>()

  constructor(private readonly opcoes: Opcoes) {
    this.estado = { ...PARADA, mudo: false, surdo: false, qualidade: qualidadeEscolhida(), volumes: lerVolumes() }
  }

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
      this.microfone.getAudioTracks()[0]!.enabled = !this.estado.mudo
      this.medidorDoMicrofone = criarMedidor(this.microfone)
      await this.abrir(vez, sala)
      if (vez !== this.vez) return
      this.sinal = setInterval(() => void this.manter(), SINAL_MS)
      this.medidor = setInterval(() => this.medir(), MEDIR_MS)
      this.medidorDaImagem = setInterval(() => void this.medirImagem(), MEDIR_IMAGEM_MS)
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
    if (this.estado.semMicrofone) return this.opcoes.aoFalhar(t('O Kymera está sem microfone. Ligue um e escolha-o nas Configurações.'))
    // Quem volta a falar também volta a ouvir.
    this.mudar({ mudo, surdo: this.estado.surdo && mudo })
    this.aplicarAparelhagem()
  }

  mudarFone(surdo = !this.estado.surdo): void {
    this.mudar({ surdo, mudo: surdo || this.estado.semMicrofone })
    this.aplicarAparelhagem()
  }

  /** Passa para o microfone escolhido agora, sem sair da chamada. */
  async trocarMicrofone(): Promise<void> {
    if (this.estado.situacao === 'parada' || !this.microfone) return
    const { vez } = this
    const troca = ++this.troca
    let microfone: MediaStream
    try {
      microfone = await abrirMicrofone()
    } catch (erro) {
      console.error('Trocar o microfone:', erro)
      if (vez === this.vez && troca === this.troca) this.opcoes.aoFalhar(explicarFalha(erro, 'o microfone'))
      return
    }
    if (vez !== this.vez || troca !== this.troca) return soltar(microfone)
    this.desligarMicrofone()
    this.microfone = microfone
    this.medidorDoMicrofone = criarMedidor(microfone)
    const [trilha] = microfone.getAudioTracks()
    trilha!.enabled = !this.estado.mudo
    this.mudar({ semMicrofone: false })
    await Promise.all([...this.ligacoes.values()].map((l) => l.trocarMicrofone(trilha!).catch(() => {})))
  }

  /** Passa o som da chamada para a saída escolhida agora. */
  trocarSaida(): void {
    for (const ligacao of this.ligacoes.values()) ligacao.trocarSaida()
  }

  /** Mostra a sala, uma transmissão ou todas. */
  verComo(modo: Modo, destaque?: string | null): void {
    this.mudarVista({ modo, ...(destaque !== undefined && { destaque }) })
  }

  private mudarVista(pedido?: Partial<Pick<Vista, 'modo' | 'destaque'>>): void {
    this.mudar(mudarVista(this.estado, this.estado.pessoas, pedido))
    this.pedirImagens()
    this.ajustarVolumes()
  }

  /** Enquanto a sala está aberta na tela, as câmeras chegam. Devolve como parar. */
  olhar(): () => void {
    this.olhando = true
    this.pedirImagens()
    return () => {
      this.olhando = false
      this.pedirImagens()
    }
  }

  /** Pede a uma pessoa que transmite a imagem dela com outra qualidade, só para este aparelho. */
  pedirQualidade(pessoa: string, qualidade: Qualidade): void {
    this.mudar({ pedidas: new Map(this.estado.pedidas).set(pessoa, qualidade) })
    this.pedirImagens()
  }

  mudarVolume(pessoa: string, mudanca: Partial<Volumes>): void {
    const { volumes, semSom } = this.estado
    const novos = new Map(volumes).set(pessoa, { ...(volumes.get(pessoa) ?? VOLUME_CHEIO), ...mudanca })
    guardarVolumes(novos)
    this.mudar({ volumes: novos })
    // Quem mexe no volume quer ouvir.
    if (mudanca.tela && semSom.has(pessoa)) this.calarTela(pessoa, false)
    else this.ajustarVolumes()
  }

  /** Toca um efeito para todos da sala, inclusive para quem tocou. */
  tocarEfeito(efeito: Efeito): void {
    const { entrada } = this
    if (!entrada || !this.mostrarEfeito(entrada.eu, efeito, PAUSA_DO_EFEITO_MS.minha)) return
    for (const ligacao of this.ligacoes.values()) ligacao.tocarEfeito(efeito.id)
  }

  /** Falso se a pessoa acabou de tocar outro. */
  private mostrarEfeito(pessoa: string, efeito: Efeito, pausa: number): boolean {
    const agora = Date.now()
    if (agora - (this.ultimoEfeito.get(pessoa) ?? 0) < pausa) return false
    this.ultimoEfeito.set(pessoa, agora)
    if (!this.estado.surdo) tocarEfeito(efeito, this.estado.volumes.get(pessoa)?.voz)
    this.mudar({ efeitos: new Map(this.estado.efeitos).set(pessoa, efeito) })
    setTimeout(() => {
      if (this.ultimoEfeito.get(pessoa) !== agora) return
      const efeitos = new Map(this.estado.efeitos)
      if (efeitos.delete(pessoa)) this.mudar({ efeitos })
    }, EFEITO_NA_TELA_MS)
    return true
  }

  calarTela(pessoa: string, calada: boolean): void {
    const semSom = new Set(this.estado.semSom)
    if (calada) semSom.add(pessoa)
    else semSom.delete(pessoa)
    this.mudar({ semSom })
    this.ajustarVolumes()
  }

  /** A qualidade da própria tela, agora e nas próximas vezes. */
  async mudarQualidade(qualidade: QualidadeFixa): Promise<void> {
    guardarQualidade(qualidade)
    this.mudar({ qualidade })
    const { minhaTela } = this.estado
    if (!minhaTela) return
    this.enviarImagens()
    // Quem captura a tela por conta própria, como o celular, já ouve a mudança.
    if (this.aoMudarCaptura) this.aoMudarCaptura(qualidade)
    else {
      await minhaTela
        .getVideoTracks()[0]
        ?.applyConstraints(pedidoDeCaptura(qualidade))
        .catch((erro) => console.error('Qualidade da captura:', erro))
    }
  }

  /** Transmite a imagem, com o som se houver. Quem escolhe o que capturar é a tela. */
  async transmitir(tela: MediaStream, { aoParar, aoMudarCaptura }: OpcoesDaTela = {}): Promise<void> {
    if (this.estado.situacao !== 'conectada' || this.estado.minhaTela) {
      soltar(tela)
      return aoParar?.()
    }
    const [imagem] = tela.getVideoTracks()
    const [som] = tela.getAudioTracks()
    if (imagem) imagem.contentHint = 'motion'
    if (som) som.contentHint = 'music'
    this.aoPararTela = aoParar
    this.aoMudarCaptura = aoMudarCaptura
    this.mudar({ minhaTela: tela })
    this.enviarImagens()
    // A pessoa também pode parar pelo próprio sistema, ou fechar a janela transmitida.
    imagem?.addEventListener('ended', () => {
      if (this.estado.minhaTela === tela) void this.pararTela()
    })
    if ((await this.manter()) || this.estado.minhaTela !== tela) return
    this.soltarTela()
    this.opcoes.aoFalhar(t('Não foi possível transmitir a tela. Confira a internet e tente de novo.'))
  }

  async pararTela(): Promise<void> {
    if (!this.estado.minhaTela) return
    this.soltarTela()
    await this.manter()
  }

  private soltarTela(): void {
    soltar(this.estado.minhaTela)
    this.mudar({ minhaTela: null })
    this.enviarImagens()
    this.aoPararTela?.()
    this.aoPararTela = undefined
    this.aoMudarCaptura = undefined
  }

  async ligarCamera(): Promise<void> {
    const { situacao, minhaCamera, pessoas } = this.estado
    if (situacao !== 'conectada' || minhaCamera || this.abrindoCamera) return
    if (typeof pessoas.find((p) => p.eu)?.camera !== 'boolean') {
      return this.opcoes.aoFalhar(t('O servidor do Kymera ainda está sendo atualizado. Tente ligar a câmera daqui a pouco.'))
    }
    const { vez } = this
    this.abrindoCamera = true
    try {
      const camera = await abrirCamera()
      if (vez !== this.vez) return soltar(camera)
      this.usarCamera(camera)
      if ((await this.manter()) || this.estado.minhaCamera !== camera) return
      this.soltarCamera()
      this.opcoes.aoFalhar(t('Não foi possível ligar a câmera. Confira a internet e tente de novo.'))
    } catch (erro) {
      console.error('Câmera:', erro)
      if (vez === this.vez) this.opcoes.aoFalhar(explicarFalha(erro, 'a câmera'))
    } finally {
      this.abrindoCamera = false
    }
  }

  private usarCamera(camera: MediaStream): void {
    const [imagem] = camera.getVideoTracks()
    if (imagem) imagem.contentHint = 'motion'
    this.mudar({ minhaCamera: camera })
    this.enviarImagens()
    imagem?.addEventListener('ended', () => {
      if (this.estado.minhaCamera === camera) void this.desligarCamera()
    })
  }

  async desligarCamera(): Promise<void> {
    if (!this.estado.minhaCamera) return
    this.soltarCamera()
    await this.manter()
  }

  private soltarCamera(): void {
    this.trocaCamera++
    soltar(this.estado.minhaCamera)
    this.mudar({ minhaCamera: null })
    this.enviarImagens()
  }

  /** Passa para a câmera escolhida agora, se ela estiver ligada na chamada. */
  async trocarCamera(): Promise<void> {
    const { minhaCamera: antiga } = this.estado
    if (!antiga) return
    const { vez } = this
    const troca = ++this.trocaCamera
    // Alguns celulares só abrem uma câmera por vez.
    soltar(antiga)
    try {
      const camera = await abrirCamera()
      if (vez !== this.vez || troca !== this.trocaCamera || this.estado.minhaCamera !== antiga) return soltar(camera)
      this.usarCamera(camera)
    } catch (erro) {
      console.error('Trocar a câmera:', erro)
      if (vez !== this.vez || troca !== this.trocaCamera || this.estado.minhaCamera !== antiga) return
      await this.desligarCamera()
      this.opcoes.aoFalhar(explicarFalha(erro, 'a câmera'))
    }
  }

  receberAviso(aviso: AvisoDaVoz): void {
    const { sala } = this.estado
    if (!sala) return
    if (aviso.tipo === 'sinal') this.receberSinal(aviso)
    else if (aviso.tipo === 'sala') {
      if (mesmaSala(aviso.sala, sala.onde)) this.receberPessoas(aviso)
    } else if (aviso.tipo === 'recusada' && 'amigo' in sala.onde && sala.onde.amigo === aviso.amigo && !this.teveGente) {
      void this.terminar(t('{nome} não pode atender agora.', { nome: sala.nome }))
    }
  }

  // Conexões

  private async abrir(vez: number, sala: SalaAberta): Promise<void> {
    const { mudo, surdo } = this.estado
    const oculto = this.opcoes.ocultarIp()
    const resposta = this.exigir(await this.opcoes.api.entrar(sala.onde, { mudo, surdo, oculto, camera: false }))
    const { bilhete, rele, pessoas } = resposta
    const eu = pessoas.find((p) => p.eu)
    if (vez !== this.vez || !eu) {
      void this.opcoes.api.sair(bilhete)
      throw new Error(t('A entrada na sala não valeu.'))
    }
    this.entrada = { bilhete, rele, oculto, entrou: eu.entrou, eu: eu.id }
    this.mudar({ situacao: 'conectada', desde: Date.now() })
    this.receberPessoas(resposta)
    // O microfone pode ter mudado enquanto o servidor respondia.
    if (mudo !== this.estado.mudo || surdo !== this.estado.surdo) void this.manter()
  }

  private receberSinal({ de, entrou, para, sinal, vez, sdp }: SinalRecebido): void {
    const { entrada } = this
    // O aviso chega a todos os aparelhos da pessoa, e só um está nesta chamada.
    if (!entrada || entrada.entrou !== para) return
    let ligacao = this.ligacoes.get(de)
    if (ligacao && ligacao.entrou > entrou) return
    // Quem acabou de entrar pode chamar antes de o aviso da sala chegar.
    if (ligacao?.entrou !== entrou) {
      const pessoa = this.estado.pessoas.find((p) => p.id === de)
      const comCamera = pessoa ? typeof pessoa.camera === 'boolean' : sdp.split('\nm=video').length > 2
      ligacao = this.ligar(entrada, de, entrou, comCamera)
    }
    void ligacao.receber({ sinal, vez, sdp })
  }

  private ligar(entrada: Entrada, pessoa: string, entrou: number, comCamera = false): Ligacao {
    this.ligacoes.get(pessoa)?.fechar()
    const chama = entrada.entrou === entrou ? entrada.eu > pessoa : entrada.entrou > entrou
    const ligacao: Ligacao = new Ligacao(entrou, chama, {
      rele: entrada.rele,
      oculto: entrada.oculto,
      microfone: this.microfone!.getAudioTracks()[0]!,
      comCamera,
      sinalizar: (sinal) => this.opcoes.api.sinalizar(entrada.bilhete, pessoa, entrou, sinal),
      aoMudar: () => {
        if (this.ligacoes.get(pessoa) !== ligacao) return
        this.conferirLigacoes()
        // A pessoa pode ter saído, ou esta pode ter sido removida da sala.
        if (!ligacao.ligada && ligacao.jaLigou) void this.manter()
      },
      aoTocarEfeito: (id) => {
        const efeito = acharEfeito(id)
        if (efeito && this.ligacoes.get(pessoa) === ligacao) this.mostrarEfeito(pessoa, efeito, PAUSA_DO_EFEITO_MS.dosOutros)
      },
      aoDesistir: (motivo) => this.avisarFalha(pessoa, motivo)
    })
    ligacao.emudecer(this.estado.surdo)
    this.ligacoes.set(pessoa, ligacao)
    this.pedirImagens()
    this.ajustarVolumes()
    return ligacao
  }

  /** Uma conexão para cada pessoa da sala, e nenhuma com quem saiu ou foi removido. */
  private sincronizar(): void {
    const { entrada } = this
    if (!entrada) return
    const { pessoas } = this.estado
    for (const [id, ligacao] of this.ligacoes) {
      // Quem chamou pode ter entrado depois desta lista.
      if (ligacao.entrou > this.quando || pessoas.some((p) => p.id === id && p.entrou === ligacao.entrou)) continue
      ligacao.fechar()
      this.ligacoes.delete(id)
    }
    for (const { id, eu, entrou, camera } of pessoas) {
      if (!eu && !this.ligacoes.has(id)) this.ligar(entrada, id, entrou, typeof camera === 'boolean')
    }
    this.conferirLigacoes()
  }

  private conferirLigacoes(): void {
    const ligacoes = [...this.ligacoes]
    // Se todas caíram juntas, o problema costuma ser a internet daqui.
    const caiu = ligacoes.length > 0 && ligacoes.every(([, l]) => !l.ligada && l.jaLigou)
    this.mudar({
      situacao: caiu ? 'voltando' : 'conectada',
      ligando: new Set(ligacoes.filter(([, l]) => !l.ligada).map(([pessoa]) => pessoa)),
      caidas: new Set(ligacoes.filter(([, l]) => !l.ligada && l.jaLigou).map(([pessoa]) => pessoa))
    })
    this.enviarImagens()
    this.mostrarImagens()
  }

  private avisarFalha(pessoa: string, motivo: 'rele' | 'rede'): void {
    const nome = this.estado.pessoas.find((p) => p.id === pessoa)?.nome ?? t('essa pessoa')
    this.opcoes.aoFalhar(
      motivo === 'rele' || this.entrada?.oculto
        ? t('O servidor que oculta o seu IP não conectou você com {nome}. O Kymera continua tentando. Se não adiantar, dá para desligar “Ocultar meu IP” nas Configurações.', { nome })
        : t('A internet de um dos lados não deixou você se conectar com {nome}. O Kymera continua tentando.', { nome })
    )
  }

  /** Conta ao servidor a situação deste aparelho. Falso se ele não ficou sabendo. */
  private manter(): Promise<boolean> {
    const tarefa = this.fila.then(async () => {
      const { entrada } = this
      if (!entrada) return false
      const { mudo, surdo, minhaTela, minhaCamera } = this.estado
      const agora = { mudo, surdo, tela: minhaTela !== null, camera: minhaCamera !== null }
      const resultado = await this.opcoes.api.manter(entrada.bilhete, agora)
      if (entrada !== this.entrada) return false
      if (resultado.ok) this.receberPessoas(resultado)
      // Sem internet por um minuto, as próprias conexões avisam que caíram.
      else if (resultado.acabou) await this.terminar(resultado.erro)
      return resultado.ok
    })
    this.fila = tarefa.catch(() => {})
    return tarefa
  }

  private async terminar(motivo?: string): Promise<void> {
    this.vez++
    clearInterval(this.sinal)
    clearInterval(this.medidor)
    clearInterval(this.medidorDaImagem)
    clearTimeout(this.fim)
    const { entrada } = this
    this.entrada = null
    for (const ligacao of this.ligacoes.values()) ligacao.fechar()
    this.ligacoes.clear()
    this.desligarMicrofone()
    this.soltarTela()
    this.soltarCamera()
    this.quando = 0
    this.teveGente = false
    this.mudar({ ...PARADA, mudo: this.estado.surdo || (this.estado.mudo && !this.estado.semMicrofone) })
    void this.opcoes.aoMudarSala?.(null)
    if (motivo) this.opcoes.aoFalhar(motivo)
    if (entrada) await this.opcoes.api.sair(entrada.bilhete)
  }

  // Quem está na sala

  private receberPessoas({ pessoas, quando }: { pessoas: PessoaNaVoz[]; quando: number }): void {
    if (quando < this.quando) return
    this.quando = quando
    this.mudar({ pessoas })
    this.mudarVista()
    this.sincronizar()
    this.acompanharAmigo()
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
    const motivo = this.teveGente ? t('A chamada terminou.') : t('{nome} não atendeu.', { nome: sala.nome })
    this.fim = setTimeout(() => void this.terminar(motivo), this.teveGente ? DESPEDIDA_MS : TOQUE_MS)
  }

  // Som e imagem

  /** Diz a cada pessoa quais imagens dela chegam aqui, e com que qualidade. */
  private pedirImagens(): void {
    const { pessoas, vendo, modo, pedidas } = this.estado
    const comCamera = this.olhando && modo === 'sala' ? pessoas.filter((p) => !p.eu && p.camera) : []
    for (const [pessoa, ligacao] of this.ligacoes) {
      ligacao.ver({
        tela: vendo.has(pessoa) ? ateOLiberado(pedidas.get(pessoa) ?? qualidadeNaVista(this.estado, pessoa)) : null,
        camera: comCamera.some((p) => p.id === pessoa) ? qualidadeDasCameras(comCamera.length) : null
      })
    }
    this.mostrarImagens()
  }

  private ajustarVolumes(): void {
    const { volumes, semSom } = this.estado
    for (const [pessoa, ligacao] of this.ligacoes) {
      const { voz, tela } = volumes.get(pessoa) ?? VOLUME_CHEIO
      ligacao.ajustarVolume({ voz, tela: semSom.has(pessoa) ? 0 : tela })
    }
  }

  /** As imagens só vão para quem pediu, e a qualidade cai quando muita gente vê. */
  private enviarImagens(): void {
    const { minhaTela, minhaCamera, qualidade } = this.estado
    const ligacoes = [...this.ligacoes.values()]
    const quantosVeem = {
      tela: ligacoes.filter((l) => l.quer.tela).length,
      camera: ligacoes.filter((l) => l.quer.camera).length
    }
    for (const ligacao of ligacoes) void ligacao.enviar({ tela: minhaTela, camera: minhaCamera, minha: qualidade, quantosVeem })
  }

  /** Vê quem recebe a própria tela, o que a segura e a demora da conexão. */
  private async medirImagem(): Promise<void> {
    const { vez } = this
    const { minhaTela, vendo, enviando } = this.estado
    const parada = vendo.size === 0 && !minhaTela && enviando.size === 0
    if (parada && this.medidas++ % MEDIR_SEM_IMAGEM > 0) return
    const medidas = await Promise.all([...this.ligacoes].map(async ([pessoa, l]) => ({ pessoa, l, ...(await l.medir()) })))
    if (vez !== this.vez) return
    const atrasos = medidas.flatMap((m) => m.atraso ?? [])
    this.mudar({
      atraso: atrasos.length > 0 ? Math.round(atrasos.reduce((a, b) => a + b) / atrasos.length) : null,
      enviando: new Map(medidas.filter(({ l }) => this.estado.minhaTela && l.quer.tela).map((m) => [m.pessoa, m.limite]))
    })
  }

  private mostrarImagens(): void {
    const { telas, cameras, vendo, pessoas } = this.estado
    const comCamera = pessoas.flatMap((p) => {
      const trilha = this.olhando && p.camera && !p.eu ? this.ligacoes.get(p.id)?.camera : null
      return trilha ? [[p.id, comTrilha(cameras.get(p.id), trilha)] as const] : []
    })
    this.mudar({
      telas: new Map([...vendo].map((id) => {
        const trilha = this.ligacoes.get(id)?.tela
        return [id, trilha ? comTrilha(telas.get(id), trilha) : null]
      })),
      telasMudas: new Set([...vendo].filter((id) => this.ligacoes.get(id)?.telaComSom === false)),
      cameras: new Map(comCamera)
    })
  }

  private async ligarMicrofone(): Promise<MediaStream> {
    try {
      return await abrirMicrofone()
    } catch (erro) {
      console.error('Microfone:', erro)
      this.opcoes.aoFalhar(t('{motivo} Você ouve, mas ninguém ouve você.', { motivo: explicarFalha(erro, 'o microfone') }))
      this.mudar({ semMicrofone: true, mudo: true })
      const silencio = criarSilencio()
      this.silencio = silencio.fechar
      return silencio.stream
    }
  }

  private desligarMicrofone(): void {
    this.silencio?.()
    this.silencio = null
    soltar(this.microfone)
    this.microfone = null
    this.medidorDoMicrofone?.fechar()
    this.medidorDoMicrofone = null
  }

  private aplicarAparelhagem(): void {
    const { mudo, surdo } = this.estado
    for (const trilha of this.microfone?.getAudioTracks() ?? []) trilha.enabled = !mudo
    for (const ligacao of this.ligacoes.values()) ligacao.emudecer(surdo)
    // A própria linha muda na hora, sem esperar o servidor.
    this.mudar({ pessoas: this.estado.pessoas.map((p) => (p.eu ? { ...p, mudo, surdo } : p)) })
    void this.manter()
  }

  private medir(): void {
    const { entrada } = this
    if (!entrada) return
    const falando = new Set([...this.ligacoes].filter(([, l]) => l.volume >= FALA).map(([pessoa]) => pessoa))
    if (!this.estado.mudo && (this.medidorDoMicrofone?.medir() ?? 0) >= FALA) falando.add(entrada.eu)
    const antes = this.estado.falando
    if (falando.size === antes.size && [...falando].every((id) => antes.has(id))) return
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
    return t('Não foi possível fazer a ligação. Confira a internet e tente de novo.')
  }

  private mudar(mudanca: Partial<EstadoDaChamada>): void {
    this.estado = { ...this.estado, ...mudanca }
    for (const avisar of this.ouvintes) avisar()
  }
}
