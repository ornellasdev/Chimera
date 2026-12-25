import { readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { Resultado } from '../../compartilhado/api'
import {
  ajustesDoJogo,
  CENA_VAZIA,
  lerAjustes,
  lerConfig,
  type AjustesDoOverlay,
  type ApiDoOverlay,
  type AvisoNoOverlay,
  type CenaDoOverlay,
  type ConfigDoOverlay,
  type Desempenho,
  type EstadoDoOverlay,
  type JanelaDoOverlay,
  type OverlayNaTela,
  type PedidoAoKymera,
  type PedidoDoOverlay,
  type SinalDoVideo,
  type VezDoOverlay
} from '../../compartilhado/overlay'
import type { Anfitriao, AvisosDasJanelas } from './janelas'

/** Por quanto tempo o aviso aparece por cima do jogo. */
const AVISO_MS = 8_000
/** Por quanto tempo ele ainda pode ser respondido no painel. */
const AVISO_NO_PAINEL_MS = 10 * 60_000
const SEM_MEDIDA: Desempenho = { fps: null, cpu: null, gpu: null, temperatura: null }

export interface Aviso {
  /** Um aviso com o mesmo id troca o anterior. */
  id: string
  titulo: string
  texto: string
  acao?: { nome: string; fazer(): void }
  /** O aviso apareceu por cima do jogo. */
  aoAbrir?(): void
}

interface Opcoes {
  arquivo: string
  wayland: boolean
  indisponivel: boolean
  verFps(): OverlayNaTela['fps']
  criarJanelas(avisos: AvisosDasJanelas, aoCair: () => void): Anfitriao
  medidor: { ligar(): void; desligar(): void }
  aoMudar(overlay: OverlayNaTela): void
  aoGuardar(config: ConfigDoOverlay): void
  /** Muda o que a interface do Kymera precisa contar. */
  aoMudarVez(vez: VezDoOverlay): void
  aoPedir(pedido: PedidoAoKymera): void
  aoSinalizar(janela: JanelaDoOverlay, sinal: SinalDoVideo): void
  mostrarKymera(): void
}

/** O overlay por cima do jogo. Só existe enquanto há um jogo aberto, para não pesar no resto do tempo. */
export class Overlay implements ApiDoOverlay {
  private config: ConfigDoOverlay
  private janelas: Anfitriao | null = null
  private jogo: string | null = null
  private experimentando = false
  /** As janelas não abriram para este jogo, e não adianta insistir. */
  private falhou = false
  private aberto = false
  private atalhoOcupado = false
  private cena: CenaDoOverlay = CENA_VAZIA
  private desempenho: Desempenho = SEM_MEDIDA
  private avisos: (AvisoNoOverlay & { fazer?: () => void; relogios: ReturnType<typeof setTimeout>[] })[] = []

  constructor(private readonly opcoes: Opcoes) {
    let dados: unknown = null
    try {
      dados = JSON.parse(readFileSync(opcoes.arquivo, 'utf8'))
    } catch {
      // Na primeira vez, o arquivo não existe.
    }
    this.config = lerConfig(dados)
  }

  /** O jogo aberto agora, pelo id na biblioteca. */
  jogoMudou(jogo: string | null): void {
    if (jogo === this.jogo) return
    this.jogo = jogo
    this.falhou = false
    this.conferir()
    this.atualizar()
  }

  medir(desempenho: Desempenho): void {
    // Um jogo da Steam pode abrir com o MangoHud mesmo com os FPS desligados aqui.
    this.desempenho = ajustesDoJogo(this.config, this.jogo).fps ? desempenho : { ...desempenho, fps: null }
    this.atualizar()
  }

  /** Mostra um cartão por cima do jogo. Devolve falso se ele não pode aparecer agora. */
  avisar({ id, titulo, texto, acao, aoAbrir }: Aviso): boolean {
    if (!this.janelas || this.jogo === null) return false
    this.tirarAviso(id)
    const depois = (ms: number, fazer: () => void) =>
      setTimeout(() => {
        fazer()
        this.atualizar()
      }, ms)
    const aviso = { id, titulo, texto, acao: acao?.nome ?? null, recente: true, fazer: acao?.fazer }
    const relogios = [
      depois(AVISO_MS, () => {
        this.avisos = this.avisos.map((a) => (a.id === id ? { ...a, recente: false } : a))
      }),
      depois(AVISO_NO_PAINEL_MS, () => this.tirarAviso(id))
    ]
    this.avisos.push({ ...aviso, relogios })
    this.atualizar()
    aoAbrir?.()
    return true
  }

  /** Se o jogo deve abrir com o MangoHud. */
  contaFps(jogo: string): boolean {
    return this.config.ligado && ajustesDoJogo(this.config, jogo).fps
  }

  /** Abre ou fecha o painel, com ou sem um jogo. */
  alternar(): void {
    if (this.janelas) return this.janelas.alternar()
    void this.experimentar()
  }

  desligar(): void {
    this.fecharJanelas()
  }

  // O que a interface do Kymera pede

  async ver(): Promise<OverlayNaTela> {
    return this.naTela()
  }

  async guardar(config: ConfigDoOverlay): Promise<Resultado> {
    this.config = lerConfig(config)
    this.opcoes.aoGuardar(this.config)
    this.falhou = false
    this.conferir()
    this.atualizar()
    this.opcoes.aoMudar(this.naTela())
    return this.gravar()
  }

  async experimentar(): Promise<Resultado> {
    if (this.opcoes.indisponivel) return { ok: false, erro: 'Este sistema não deixa o Kymera ficar por cima dos jogos.' }
    if (!this.config.ligado) return { ok: false, erro: 'Ligue o overlay para experimentar.' }
    this.experimentando = true
    this.falhou = false
    this.conferir()
    this.atualizar()
    this.janelas?.alternar(true)
    return { ok: true }
  }

  async vez(): Promise<VezDoOverlay> {
    return { ativo: this.janelas !== null, aberto: this.aberto }
  }

  async contar(cena: CenaDoOverlay): Promise<void> {
    this.cena = cena
    this.atualizar()
  }

  async sinalizar(janela: JanelaDoOverlay, sinal: SinalDoVideo): Promise<void> {
    this.janelas?.sinalizar(janela, sinal)
  }

  async mostrarKymera(): Promise<void> {
    this.opcoes.mostrarKymera()
  }

  // O que o painel pede

  private pedir(janela: JanelaDoOverlay, pedido: PedidoDoOverlay): void {
    switch (pedido.tipo) {
      case 'pronto':
      case 'fechar':
        return
      case 'sinal':
        return this.opcoes.aoSinalizar(janela, pedido.sinal)
      case 'fixar':
        return this.ajustar((a) => ({ ...a, fixadas: { ...a.fixadas, [pedido.peca]: pedido.fixada } }))
      case 'opacidade':
        return this.ajustar((a) => ({ ...a, opacidade: pedido.opacidade }))
      case 'ocultar-mensagens':
        return this.ajustar((a) => ({ ...a, ocultarMensagens: pedido.ocultar }))
      case 'aviso': {
        const aviso = this.avisos.find((a) => a.id === pedido.id)
        this.tirarAviso(pedido.id)
        this.atualizar()
        if (pedido.fazer) aviso?.fazer?.()
        return
      }
      case 'transmitir':
        // A escolha da tela é uma janela do Kymera.
        this.janelas?.alternar(false)
        this.opcoes.mostrarKymera()
        return this.opcoes.aoPedir(pedido)
      default:
        return this.opcoes.aoPedir(pedido)
    }
  }

  /** Muda os ajustes que valem agora: os do jogo aberto, se ele tiver os próprios, ou os de todos. */
  private ajustar(mudar: (ajustes: AjustesDoOverlay) => AjustesDoOverlay): void {
    const { jogo, config } = this
    const novos = lerAjustes(mudar(ajustesDoJogo(config, jogo)))
    this.config =
      jogo !== null && config.jogos[jogo] ? { ...config, jogos: { ...config.jogos, [jogo]: novos } } : { ...config, geral: novos }
    this.atualizar()
    this.opcoes.aoMudar(this.naTela())
    void this.gravar()
  }

  // As janelas

  private conferir(): void {
    const { indisponivel } = this.opcoes
    const precisa = !indisponivel && !this.falhou && this.config.ligado && (this.jogo !== null || this.experimentando)
    if (precisa === (this.janelas !== null)) return
    if (!precisa) return this.fecharJanelas()
    const avisos: AvisosDasJanelas = {
      aoPedir: (janela, pedido) => this.pedir(janela, pedido),
      aoAbrir: (aberto) => this.abriu(aberto),
      aoRegistrar: (livre) => {
        this.atalhoOcupado = !livre
        this.opcoes.aoMudar(this.naTela())
      }
    }
    this.janelas = this.opcoes.criarJanelas(avisos, () => {
      this.falhou = true
      this.fecharJanelas()
    })
    this.opcoes.medidor.ligar()
    this.mudarVez()
  }

  private abriu(aberto: boolean): void {
    this.aberto = aberto
    if (!aberto && this.experimentando) {
      this.experimentando = false
      this.conferir()
      if (!this.janelas) return
    }
    this.mudarVez()
  }

  private fecharJanelas(): void {
    const { janelas } = this
    if (!janelas) return
    this.janelas = null
    this.aberto = false
    this.experimentando = false
    this.atalhoOcupado = false
    this.desempenho = SEM_MEDIDA
    this.cena = CENA_VAZIA
    for (const { id } of [...this.avisos]) this.tirarAviso(id)
    this.opcoes.medidor.desligar()
    janelas.fechar()
    this.mudarVez()
  }

  private mudarVez(): void {
    this.opcoes.aoMudarVez({ ativo: this.janelas !== null, aberto: this.aberto })
    this.opcoes.aoMudar(this.naTela())
  }

  private atualizar(): void {
    this.janelas?.mostrar(this.estado())
  }

  private estado(): EstadoDoOverlay {
    const { cena, config, desempenho, jogo } = this
    return {
      cena,
      desempenho,
      ajustes: ajustesDoJogo(config, jogo),
      atalho: config.atalho,
      avisos: this.avisos.map(({ id, titulo, texto, acao, recente }) => ({ id, titulo, texto, acao, recente }))
    }
  }

  private naTela(): OverlayNaTela {
    const { wayland, indisponivel } = this.opcoes
    return { config: this.config, ativo: this.janelas !== null, atalhoOcupado: this.atalhoOcupado, wayland, indisponivel, fps: this.opcoes.verFps() }
  }

  /** O idioma mudou, e as janelas abertas estão no anterior. */
  abrirDeNovo(): void {
    this.fecharJanelas()
    this.conferir()
    this.atualizar()
  }

  /** Ao sair da conta, os avisos dela somem. */
  esquecerAvisos(): void {
    for (const { id } of this.avisos) this.tirarAviso(id)
    this.atualizar()
  }

  private tirarAviso(id: string): void {
    this.avisos.find((a) => a.id === id)?.relogios.forEach(clearTimeout)
    this.avisos = this.avisos.filter((a) => a.id !== id)
  }

  private async gravar(): Promise<Resultado> {
    try {
      await mkdir(dirname(this.opcoes.arquivo), { recursive: true })
      await writeFile(this.opcoes.arquivo, JSON.stringify(this.config))
      return { ok: true }
    } catch (erro) {
      console.error('Não foi possível guardar os ajustes do overlay:', erro)
      return { ok: false, erro: 'Os ajustes valem agora, mas não foi possível guardá-los.' }
    }
  }
}
