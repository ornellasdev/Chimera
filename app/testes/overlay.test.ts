import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AJUSTES_PADRAO,
  atalhoValido,
  CENA_VAZIA,
  CONFIG_PADRAO,
  lerConfig,
  lerTeclas,
  pecasNaTela,
  teclasDoAtalho,
  type CenaDoOverlay,
  type EstadoDoOverlay,
  type PedidoDoOverlay
} from '../src/compartilhado/overlay'
import { lerAmd, lerNvidia, somarTempos, usoDoProcessador } from '../src/main/overlay/desempenho'
import type { AvisosDasJanelas } from '../src/main/overlay/janelas'
import { lerFps, MangoHud } from '../src/main/overlay/mangohud'
import { Overlay } from '../src/main/overlay/overlay'

let pasta: string
beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'overlay-'))
})
afterEach(() => {
  vi.useRealTimers()
  rmSync(pasta, { recursive: true, force: true })
})

describe('ajustes', () => {
  it('aproveita o que vale e troca o resto pelo padrão', () => {
    expect(lerConfig(null)).toEqual(CONFIG_PADRAO)
    const lida = lerConfig({
      ligado: false,
      atalho: 'O',
      geral: { opacidade: 0, fixadas: { chat: true, voz: 'não' }, lugares: { chat: { x: 7, y: 'baixo' } } },
      jogos: { farol: { opacidade: 0.5 } }
    })
    expect(lida.ligado).toBe(false)
    expect(lida.atalho).toBe(CONFIG_PADRAO.atalho)
    expect(lida.geral.opacidade).toBe(0.3)
    expect(lida.geral.fixadas).toEqual({ ...AJUSTES_PADRAO.fixadas, chat: true })
    expect(lida.geral.lugares.chat).toEqual({ x: 1, y: 1 })
    expect(lida.jogos.farol).toEqual({ ...AJUSTES_PADRAO, opacidade: 0.5 })
  })

  it('só aceita um atalho que não atrapalha quem digita', () => {
    for (const bom of ['Control+Shift+O', 'Alt+1', 'Super+G', 'F9', 'Shift+F5', 'Control+F24']) expect(atalhoValido(bom), bom).toBe(true)
    for (const ruim of ['', 'O', 'Shift+O', 'Control', 'Control+', 'Control+Ç', 'F25', 'Control+F0']) expect(atalhoValido(ruim), ruim).toBe(false)
  })

  it('lê as teclas apertadas e mostra o nome delas', () => {
    const nada = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false }
    expect(lerTeclas({ ...nada, ctrlKey: true, shiftKey: true, code: 'KeyO' })).toBe('Control+Shift+O')
    expect(lerTeclas({ ...nada, code: 'F9' })).toBe('F9')
    expect(lerTeclas({ ...nada, code: 'KeyO' })).toBeNull()
    expect(lerTeclas({ ...nada, ctrlKey: true, code: 'ControlLeft' })).toBeNull()
    expect(teclasDoAtalho('Control+Super+O')).toEqual(['Ctrl', 'Win', 'O'])
  })
})

describe('desempenho', () => {
  it('conta o uso do processador entre duas medidas', () => {
    const antes = somarTempos([{ times: { user: 10, idle: 90 } }, { times: { user: 0, idle: 100 } }])
    const agora = somarTempos([{ times: { user: 60, idle: 140 } }, { times: { user: 0, idle: 200 } }])
    expect(usoDoProcessador(antes, agora)).toBe(25)
    expect(usoDoProcessador(agora, agora)).toBeNull()
  })

  it('lê as placas da NVIDIA e da AMD, e não inventa o que falta', async () => {
    expect(lerNvidia('83, 68')).toEqual({ gpu: 83, temperatura: 68 })
    expect(lerNvidia('[N/A], 41')).toEqual({ gpu: null, temperatura: 41 })
    expect(lerNvidia('No devices were found')).toEqual({ gpu: null, temperatura: null })
    expect(await lerAmd(join(pasta, 'nada'))).toEqual({ gpu: null, temperatura: null })
    const sensor = join(pasta, 'card1/device/hwmon/hwmon3')
    mkdirSync(sensor, { recursive: true })
    writeFileSync(join(pasta, 'card1/device/gpu_busy_percent'), '37\n')
    writeFileSync(join(sensor, 'temp1_input'), '55600\n')
    expect(await lerAmd(pasta)).toEqual({ gpu: 37, temperatura: 56 })
  })
})

describe('MangoHud', () => {
  const CABECALHO = 'os,cpu\nCachyOS,Ryzen\nfps,frametime,elapsed\n'

  it('faz a média dos quadros e ignora a linha pela metade', () => {
    expect(lerFps(CABECALHO)).toBeNull()
    expect(lerFps(`${CABECALHO}60,16.6,1\n30,33.3,2\n9`)).toBe(40)
    expect(lerFps(`0.5,2\n${'60.1,16.6,1\n'.repeat(9)}`)).toBe(60)
  })

  it('lê a medição do jogo aberto e apaga as antigas', async () => {
    const mango = new MangoHud(join(pasta, 'fps'))
    expect(await mango.ler()).toBeNull()
    mango.preparar(true)
    expect(readFileSync(mango.configuracao, 'utf8')).toContain(`output_folder=${join(pasta, 'fps/medicoes')}\n`)
    const [velha, atual, resumo] = ['a.csv', 'b.csv', 'b_summary.csv'].map((n) => join(pasta, 'fps/medicoes', n)) as [string, string, string]
    writeFileSync(velha, `${CABECALHO}999,1,1\n`)
    utimesSync(velha, new Date(0), new Date(0))
    writeFileSync(atual, `${CABECALHO}144,6.9,1\n`)
    writeFileSync(resumo, 'Average FPS\n1,\n')
    expect(await mango.ler()).toBe(144)
    expect(await mango.ler(Date.now() + 10_000)).toBeNull()
    await mango.limpar()
    expect(existsSync(velha)).toBe(false)
    expect(existsSync(atual)).toBe(true)
    mango.preparar(false)
    expect(readFileSync(mango.configuracao, 'utf8')).toBe('no_display\n')
  })
})

const NA_SALA: CenaDoOverlay = {
  ...CENA_VAZIA,
  sala: { nome: 'Sala', detalhe: null, situacao: 'conectada', mudo: false, surdo: false, transmitindo: false }
}

function criar({ indisponivel = false } = {}) {
  let avisos!: AvisosDasJanelas
  let cair!: () => void
  const estados: EstadoDoOverlay[] = []
  const janelas = { mostrar: vi.fn((e: EstadoDoOverlay) => void estados.push(e)), alternar: vi.fn(), sinalizar: vi.fn(), fechar: vi.fn() }
  const criarJanelas = vi.fn((a: AvisosDasJanelas, aoCair: () => void) => {
    avisos = a
    cair = aoCair
    return janelas
  })
  const medidor = { ligar: vi.fn(), desligar: vi.fn() }
  const aoPedir = vi.fn()
  const mostrarKymera = vi.fn()
  const arquivo = join(pasta, 'overlay.json')
  const overlay = new Overlay({
    arquivo,
    wayland: false,
    indisponivel,
    criarJanelas,
    medidor,
    verFps: () => null,
    aoMudar: vi.fn(),
    aoGuardar: vi.fn(),
    aoMudarVez: vi.fn(),
    aoPedir,
    aoSinalizar: vi.fn(),
    mostrarKymera
  })
  return {
    overlay,
    arquivo,
    janelas,
    criarJanelas,
    medidor,
    aoPedir,
    mostrarKymera,
    pedir: (pedido: PedidoDoOverlay) => avisos.aoPedir('painel', pedido),
    abriu: (aberto: boolean) => avisos.aoAbrir(aberto),
    cair: () => cair(),
    ultimo: () => estados.at(-1)!
  }
}

describe('overlay', () => {
  it('só existe enquanto há um jogo aberto', () => {
    const { overlay, criarJanelas, janelas, medidor } = criar()
    expect(criarJanelas).not.toHaveBeenCalled()
    overlay.jogoMudou('farol')
    overlay.jogoMudou('farol')
    expect(criarJanelas).toHaveBeenCalledOnce()
    expect(medidor.ligar).toHaveBeenCalledOnce()
    overlay.jogoMudou(null)
    expect(janelas.fechar).toHaveBeenCalledOnce()
    expect(medidor.desligar).toHaveBeenCalledOnce()
  })

  it('desligado ou sem suporte, não abre nada', async () => {
    const desligado = criar()
    await desligado.overlay.guardar({ ...CONFIG_PADRAO, ligado: false })
    desligado.overlay.jogoMudou('farol')
    expect(desligado.criarJanelas).not.toHaveBeenCalled()
    expect((await desligado.overlay.experimentar()).ok).toBe(false)
    const semSuporte = criar({ indisponivel: true })
    semSuporte.overlay.jogoMudou('farol')
    expect(semSuporte.criarJanelas).not.toHaveBeenCalled()
    expect((await semSuporte.overlay.experimentar()).ok).toBe(false)
  })

  it('ao experimentar sem um jogo, some quando o painel fecha', async () => {
    const { overlay, janelas, abriu } = criar()
    expect(await overlay.experimentar()).toEqual({ ok: true })
    expect(janelas.alternar).toHaveBeenCalledWith(true)
    abriu(true)
    expect(await overlay.vez()).toEqual({ ativo: true, aberto: true })
    abriu(false)
    expect(janelas.fechar).toHaveBeenCalledOnce()
    expect(await overlay.vez()).toEqual({ ativo: false, aberto: false })
  })

  it('se as janelas caem, não insiste até o próximo jogo', () => {
    const { overlay, criarJanelas, cair } = criar()
    overlay.jogoMudou('farol')
    cair()
    overlay.medir({ fps: null, cpu: 1, gpu: null, temperatura: null })
    expect(criarJanelas).toHaveBeenCalledOnce()
    overlay.jogoMudou('dunas')
    expect(criarJanelas).toHaveBeenCalledTimes(2)
  })

  it('fixar vale para o jogo com ajustes próprios, sem mexer nos outros', async () => {
    const { overlay, arquivo, pedir, ultimo } = criar()
    await overlay.guardar({ ...CONFIG_PADRAO, jogos: { farol: AJUSTES_PADRAO } })
    overlay.jogoMudou('farol')
    pedir({ tipo: 'fixar', peca: 'chat', fixada: true })
    expect(ultimo().ajustes.fixadas.chat).toBe(true)
    const { config } = await overlay.ver()
    expect(config.jogos.farol!.fixadas.chat).toBe(true)
    expect(config.geral.fixadas.chat).toBe(false)
    await vi.waitFor(() => expect(lerConfig(JSON.parse(readFileSync(arquivo, 'utf8')))).toEqual(config))
  })

  it('os FPS começam desligados e podem valer para um jogo só', async () => {
    const { overlay, ultimo } = criar()
    const medida = { fps: 60, cpu: 12, gpu: null, temperatura: null }
    expect(overlay.contaFps('farol')).toBe(false)
    await overlay.guardar({ ...CONFIG_PADRAO, jogos: { farol: { ...AJUSTES_PADRAO, fps: true } } })
    expect([overlay.contaFps('farol'), overlay.contaFps('dunas')]).toEqual([true, false])
    overlay.jogoMudou('farol')
    overlay.medir(medida)
    expect(ultimo().desempenho.fps).toBe(60)
    overlay.jogoMudou('dunas')
    overlay.medir(medida)
    expect(ultimo().desempenho.fps).toBeNull()
  })

  it('mostra o aviso por um tempo, e depois só no painel', () => {
    vi.useFakeTimers()
    const { overlay, pedir, ultimo } = criar()
    const [fazer, aoAbrir] = [vi.fn(), vi.fn()]
    const aviso = { id: 'partida', titulo: 'Partida', texto: 'Começa em 10 minutos', acao: { nome: 'Vou jogar', fazer }, aoAbrir }
    expect(overlay.avisar(aviso)).toBe(false)
    expect(aoAbrir).not.toHaveBeenCalled()
    overlay.jogoMudou('farol')
    expect(overlay.avisar(aviso)).toBe(true)
    expect(overlay.avisar(aviso)).toBe(true)
    expect(aoAbrir).toHaveBeenCalledTimes(2)
    expect(ultimo().avisos).toEqual([{ id: 'partida', titulo: 'Partida', texto: 'Começa em 10 minutos', acao: 'Vou jogar', recente: true }])
    vi.advanceTimersByTime(8_000)
    expect(ultimo().avisos[0]!.recente).toBe(false)
    pedir({ tipo: 'aviso', id: 'partida', fazer: true })
    expect(fazer).toHaveBeenCalledOnce()
    expect(ultimo().avisos).toEqual([])
    overlay.avisar(aviso)
    overlay.esquecerAvisos()
    expect(ultimo().avisos).toEqual([])
  })

  it('para transmitir, fecha o painel e mostra o Kymera, que tem a escolha da tela', () => {
    const { overlay, janelas, aoPedir, mostrarKymera, pedir } = criar()
    overlay.jogoMudou('farol')
    pedir({ tipo: 'transmitir' })
    expect(janelas.alternar).toHaveBeenCalledWith(false)
    expect(mostrarKymera).toHaveBeenCalledOnce()
    expect(aoPedir).toHaveBeenCalledWith({ tipo: 'transmitir' })
  })

  it('só põe por cima do jogo o que está fixado e tem algo para mostrar', async () => {
    const { overlay, ultimo } = criar()
    overlay.jogoMudou('farol')
    expect(pecasNaTela(ultimo())).toEqual([])
    await overlay.contar(NA_SALA)
    overlay.medir({ fps: 60, cpu: 12, gpu: null, temperatura: null })
    expect(pecasNaTela(ultimo())).toEqual(['desempenho', 'voz'])
  })
})
