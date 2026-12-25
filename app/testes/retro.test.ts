import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RetroNaTela } from '../src/compartilhado/api'
import { acharPeloNome, enderecoDaImagem, Retro, simplificarNome, type DadosDoRetro, type GuardaDoRetro } from '../src/main/retro'
import { guardarRetroEm } from '../src/main/retro-guardado'
import { CHAVE, criarRetro } from './retro-de-mentira.mjs'

const RETROARCH = { nome: 'RetroArch', temConquistas: true }

let site: ReturnType<typeof criarRetro>
let enderecos: string[]
let telas: RetroNaTela[]
const terminou = vi.fn()

const naMemoria = (): GuardaDoRetro & { dados: DadosDoRetro | null } => ({
  dados: null,
  async ler() {
    return this.dados
  },
  async gravar(dados) {
    this.dados = structuredClone(dados)
  },
  async apagar() {
    this.dados = null
  }
})

const criar = () =>
  new Retro({
    versao: '1.2.3',
    buscar: async (url) => {
      enderecos.push(url)
      const { status, corpo } = site.responder(url)
      return Response.json(corpo, { status })
    },
    abrir: async (url) => void enderecos.push(url),
    aoMudar: (tela) => telas.push(tela),
    aoTerminarPartida: terminou
  })

beforeEach(() => {
  site = criarRetro()
  enderecos = []
  telas = []
  terminou.mockClear()
  vi.useFakeTimers({ now: new Date('2026-12-25T12:00:00Z') })
})
afterEach(() => vi.useRealTimers())

const ligado = async (guarda = naMemoria()) => {
  const retro = criar()
  await retro.usar('ana', guarda)
  expect(await retro.ligar(' ana ', ` ${CHAVE} `)).toEqual({ ok: true })
  await retro.atualizar()
  return { retro, guarda }
}

describe('ligar a conta', () => {
  it('mostra os pontos e os jogos, do mais novo ao mais antigo', async () => {
    const { retro } = await ligado()
    const tela = await retro.ver()
    expect(tela.conta).toMatchObject({ nome: 'ana', pontos: 1245, pontosCasuais: 80 })
    expect(tela.jogos[0]).toEqual({
      id: 1,
      nome: 'Sonic the Hedgehog',
      console: 'Mega Drive',
      icone: 'https://media.retroachievements.org/Images/067895.png',
      feitas: 2,
      total: 4,
      ultima: '2026-12-01T12:00:00.000Z'
    })
  })

  it('explica a chave errada e o nome que não existe, sem guardar nada', async () => {
    const guarda = naMemoria()
    const retro = criar()
    await retro.usar('ana', guarda)
    expect(await retro.ligar('ana', 'errada')).toMatchObject({ ok: false, erro: expect.stringContaining('chave') })
    expect(await retro.ligar('ninguem', CHAVE)).toMatchObject({ ok: false, erro: expect.stringContaining('nome') })
    expect(guarda.dados).toBeNull()
  })

  it('nunca mostra a chave à interface', async () => {
    await ligado()
    expect(JSON.stringify(telas)).not.toContain(CHAVE)
  })

  it('separa as contas do Kymera e apaga tudo ao desligar', async () => {
    const { retro, guarda } = await ligado()
    await retro.usar('bia', naMemoria())
    expect((await retro.ver()).conta).toBeNull()
    await retro.usar('ana', guarda)
    expect((await retro.ver()).conta?.nome).toBe('ana')
    await retro.desligar()
    expect(guarda.dados).toBeNull()
    expect((await retro.ver()).jogos).toEqual([])
  })

  it('guarda os dados de antes quando o site falha', async () => {
    const { retro } = await ligado()
    site.status = 500
    expect((await retro.atualizar()).ok).toBe(false)
    const tela = await retro.ver()
    expect(tela.erro).toContain('falhou')
    expect(tela.jogos).toHaveLength(6)
  })
})

it('lista cada conquista com a raridade', async () => {
  const { retro } = await ligado()
  const resultado = await retro.verJogo(1)
  if (!resultado.ok) throw new Error(resultado.erro)
  expect(resultado.conquistas.map((c) => c.feita)).toEqual([true, true, false, false])
  expect(resultado.conquistas[0]).toMatchObject({ feitaEm: '2026-11-30T10:00:00.000Z', raridade: 50, fonte: 'retro' })
  expect(resultado.conquistas[3]!.icone).toBe('https://media.retroachievements.org/Badge/4_lock.png')
})

describe('com um emulador aberto', () => {
  it('mostra o jogo, vê a conquista nova e resume no fim', async () => {
    const { retro } = await ligado()
    site.jogandoEm = new Date()
    retro.mudarEmulador(RETROARCH)
    await vi.advanceTimersByTimeAsync(0)
    expect(retro.jogoAberto).toBe('Sonic the Hedgehog')

    site.feitas = 3
    site.ultima = new Date(Date.now() + 30_000)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(retro.contagem('Sonic The Hedgehog (USA, Europe)')).toEqual({ feitas: 3, total: 4 })

    retro.mudarEmulador(null)
    await vi.advanceTimersByTimeAsync(0)
    expect(terminou).toHaveBeenCalledExactlyOnceWith({ quantas: 1, jogo: 'Sonic the Hedgehog' })
    expect(retro.jogoAberto).toBeNull()
  })

  it('faz um pedido por minuto, e nenhum depois de fechar', async () => {
    const { retro } = await ligado()
    site.jogandoEm = new Date()
    site.pedidos.length = 0
    retro.mudarEmulador(RETROARCH)
    await vi.advanceTimersByTimeAsync(180_000)
    expect(site.pedidos).toEqual(Array(4).fill('GetUserRecentlyPlayedGames'))
    retro.mudarEmulador(null)
    await vi.advanceTimersByTimeAsync(0)
    site.pedidos.length = 0
    await vi.advanceTimersByTimeAsync(600_000)
    expect(site.pedidos).toEqual([])
    expect(terminou).not.toHaveBeenCalled()
  })

  it('não toma um jogo antigo pelo de agora', async () => {
    const { retro } = await ligado()
    retro.mudarEmulador(RETROARCH)
    await vi.advanceTimersByTimeAsync(0)
    expect(retro.jogoAberto).toBeNull()
  })

  it('não pergunta nada por um emulador sem RetroAchievements', async () => {
    const { retro } = await ligado()
    site.pedidos.length = 0
    retro.mudarEmulador({ nome: 'Cemu', temConquistas: false })
    await vi.advanceTimersByTimeAsync(120_000)
    expect(site.pedidos).toEqual([])
  })
})

describe('jogos da biblioteca', () => {
  it('acha pelo nome do arquivo e não adivinha entre dois consoles', async () => {
    const { retro } = await ligado()
    const { jogos } = await retro.ver()
    expect(acharPeloNome(jogos, 'Legend of Zelda, The - A Link to the Past (USA)')?.id).toBe(355)
    expect(acharPeloNome(jogos, 'The Legend of Zelda: A Link to the Past')?.id).toBe(355)
    expect(acharPeloNome(jogos, 'Pokémon Blue Version')?.id).toBe(724)
    expect(acharPeloNome(jogos, 'Tetris')).toBeNull()
    expect(acharPeloNome(jogos, '(USA)')).toBeNull()
    expect(simplificarNome('Sonic & Knuckles')).toBe(simplificarNome('Sonic and Knuckles'))
  })

  it('leva as conquistas feitas à coleção', async () => {
    const { retro } = await ligado()
    expect(retro.colecao([{ id: 'x', nome: 'Sonic the Hedgehog' }, { id: 'y', nome: 'Tetris' }])).toMatchObject([
      { jogo: 'x', nome: 'Isso foi fácil', raridade: 50 },
      { jogo: 'x', nome: 'Todos os anéis', raridade: 40 }
    ])
  })

  it('leva também as de jogos que não estão nela', async () => {
    const { retro } = await ligado()
    expect(retro.colecao()[0]).toMatchObject({
      jogo: 'retro:1',
      deFora: { nome: 'Sonic the Hedgehog', capa: 'https://media.retroachievements.org/Images/067895.png' }
    })
  })

  it('lê todas, desde a primeira, e depois só as novas', async () => {
    site.antigas = Array.from({ length: 1200 }, (_, i) => ({
      Date: new Date(Date.UTC(2020, 0, 1) + i * 60_000).toISOString().slice(0, 19).replace('T', ' '),
      AchievementID: 1000 + i,
      Title: `Antiga ${i}`,
      GameID: 355
    }))
    const { retro, guarda } = await ligado()
    expect(retro.colecao()).toHaveLength(1202)
    const vezes = (metodo: string) => site.pedidos.filter((p) => p === metodo).length
    expect(vezes('GetAchievementsEarnedBetween')).toBe(3)
    expect(guarda.dados?.recentes).toHaveLength(1202)

    site.pedidos.length = 0
    await retro.atualizar()
    expect(vezes('GetAchievementsEarnedBetween')).toBe(1)
    expect(vezes('GetGameInfoAndUserProgress')).toBe(0)
    site.feitas = 3
    site.ultima = new Date('2026-12-02T12:00:00Z')
    await retro.atualizar()
    expect(retro.colecao()).toHaveLength(1203)
    expect(vezes('GetGameInfoAndUserProgress')).toBe(1)
  })
})

it('só abre páginas do site e só busca imagens dele', async () => {
  const retro = criar()
  await retro.abrirFora(355)
  expect(enderecos).toEqual(['https://retroachievements.org/game/355'])
  expect((await retro.abrirFora('../x' as never)).ok).toBe(false)
  expect((await retro.abrirFora('toString' as never)).ok).toBe(false)
  expect(enderecoDaImagem('/Badge/1_lock.png')).toBe('https://media.retroachievements.org/Badge/1_lock.png')
  expect(enderecoDaImagem('/Badge/../API/x.png')).toBeNull()
})

it('guarda a chave cifrada no arquivo', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'retro-'))
  const arquivo = join(pasta, 'retro.json')
  const inverter = async (texto: string) => [...texto].reverse().join('')
  const guarda = guardarRetroEm(arquivo, { cifrar: inverter, decifrar: inverter })
  expect(await guarda.ler()).toBeNull()
  const { guarda: memoria } = await ligado()
  await guarda.gravar(memoria.dados!)
  expect(readFileSync(arquivo, 'utf8')).not.toContain(CHAVE)
  expect(await guarda.ler()).toEqual(memoria.dados)
  await guarda.apagar()
  expect(await guarda.ler()).toBeNull()
  rmSync(pasta, { recursive: true })
})
