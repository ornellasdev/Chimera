import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Musica } from '../src/compartilhado/musica'
import { Amigos, type JogoAberto } from '../src/main/amigos'

const FAROL: JogoAberto = { nome: 'Farol', appId: '100' }
const LISTA = {
  codigo: 'ABCD2345',
  amigos: [{ id: 'bia', nome: 'Bia', avatar: 'https://a/b.jpg', estado: 'online', jogo: FAROL }],
  recebidos: [],
  enviados: []
}

let pasta: string
let jogo: JogoAberto | null
let longe: boolean
let emUso: boolean
let pediram: string[]
const spotify = { tocando: null as Musica | null, ligar: vi.fn() }
let resposta: unknown
const pedir = vi.fn(async (_metodo: string, _caminho: string, _corpo?: unknown): Promise<any> => resposta)

beforeEach(() => {
  vi.useFakeTimers()
  pasta = mkdtempSync(join(tmpdir(), 'amigos-'))
  jogo = null
  longe = false
  emUso = true
  pediram = []
  spotify.tocando = null
  spotify.ligar.mockClear()
  resposta = { ok: true, dados: LISTA }
  pedir.mockClear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  rmSync(pasta, { recursive: true, force: true })
})

const criar = () =>
  new Amigos({
    arquivo: () => join(pasta, 'amigos.json'),
    pedir,
    jogoAberto: () => jogo,
    spotify,
    longe: () => longe,
    emUso: () => emUso,
    aoMudar: () => {},
    aoReceberPedido: ({ nome }) => pediram.push(nome)
  })
const ultimo = () => pedir.mock.lastCall?.[2]

it('avisa ao entrar e de tempos em tempos, com calma em segundo plano', async () => {
  const amigos = criar()
  await vi.advanceTimersByTimeAsync(300_000)
  expect(pedir).not.toHaveBeenCalled()

  amigos.ligar(true)
  await vi.advanceTimersByTimeAsync(0)
  expect(pedir).toHaveBeenCalledTimes(1)
  expect(amigos.naTela()).toMatchObject({ situacao: 'pronta', codigo: 'ABCD2345' })
  emUso = false
  await vi.advanceTimersByTimeAsync(60_000)
  expect(pedir).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(179_000)
  expect(pedir).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(1_000)
  expect(pedir).toHaveBeenCalledTimes(3)
})

it('conta o jogo na hora e só fica ausente sem um jogo aberto', async () => {
  const amigos = criar()
  amigos.ligar(true)
  await vi.advanceTimersByTimeAsync(0)
  amigos.algoMudou()
  expect(pedir).toHaveBeenCalledTimes(1)

  jogo = FAROL
  longe = true
  amigos.algoMudou()
  await vi.advanceTimersByTimeAsync(0)
  expect(ultimo()).toEqual({ estado: 'online', jogo: FAROL })
  jogo = null
  amigos.algoMudou()
  await vi.advanceTimersByTimeAsync(0)
  expect(ultimo()).toEqual({ estado: 'ausente', jogo: null })
})

it('respeita a escolha de esconder o jogo ou ficar invisível, também na próxima vez', async () => {
  jogo = FAROL
  const amigos = criar()
  amigos.ligar(true)
  expect(await amigos.mudarModo('sem-jogo')).toEqual({ ok: true })
  await vi.advanceTimersByTimeAsync(0)
  expect(ultimo()).toEqual({ estado: 'online', jogo: null })
  await amigos.mudarModo('invisivel')

  const outra = criar()
  expect(outra.naTela().modo).toBe('invisivel')
  outra.ligar(true)
  await vi.advanceTimersByTimeAsync(0)
  expect(ultimo()).toEqual({ estado: 'invisivel', jogo: null })
  expect((await outra.mudarModo('outro')).ok).toBe(false)
})

it('fica invisível se a escolha salva estiver estragada', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  writeFileSync(join(pasta, 'amigos.json'), '{')
  expect(criar().naTela().modo).toBe('invisivel')
})

it('não mostra o endereço da foto nem dá alguém por online sem conexão', async () => {
  const amigos = criar()
  amigos.ligar(true)
  await vi.advanceTimersByTimeAsync(0)
  expect(amigos.naTela().amigos[0]).toEqual({
    id: 'bia',
    nome: 'Bia',
    avatar: 'capa://amigo/bia/b.jpg',
    verificacao: null,
    descricao: '',
    estado: 'online',
    jogo: { nome: 'Farol', capa: 'capa://jogo-de-amigo/100' },
    musica: null
  })
  expect(amigos.avatar('bia')).toBe('https://a/b.jpg')
  expect([amigos.algumJoga('100'), amigos.algumJoga('200')]).toEqual([true, false])

  resposta = { ok: false, erro: 'fora' }
  await vi.advanceTimersByTimeAsync(60_000)
  expect(amigos.naTela()).toMatchObject({ situacao: 'sem-conexao', amigos: [{ estado: 'offline', jogo: null }] })
})

it('ao sair, esquece a lista, avisa e ignora a resposta atrasada', async () => {
  const amigos = criar()
  amigos.ligar(true)
  await amigos.despedir()
  expect(ultimo()).toEqual({ estado: 'invisivel', jogo: null, saindo: true })
  await vi.advanceTimersByTimeAsync(600_000)
  expect(pedir).toHaveBeenCalledTimes(2)
  expect(amigos.naTela().amigos).toEqual([])
})

it('volta a avisar se não conseguir apagar os dados', async () => {
  const amigos = criar()
  amigos.ligar(true)
  await vi.advanceTimersByTimeAsync(0)
  resposta = { ok: false, erro: 'fora' }
  expect(await amigos.apagar()).toEqual({ ok: false, erro: 'fora' })
  await vi.advanceTimersByTimeAsync(0)
  expect(ultimo()).toMatchObject({ estado: 'online' })
})

const MARE: Musica = { nome: 'Maré', artista: 'Os Faróis', faixa: 'a1B2c3D4e5F6g7H8i9J0k1' }

it('só lê e conta a música depois que a pessoa liga a opção, e apaga ao desligar', async () => {
  const amigos = criar()
  amigos.ligar(true)
  await vi.advanceTimersByTimeAsync(0)
  expect(spotify.ligar).toHaveBeenLastCalledWith(false)
  expect(ultimo()).toEqual({ estado: 'online', jogo: null })

  await amigos.mostrarMusica(true)
  expect(spotify.ligar).toHaveBeenLastCalledWith(true)
  spotify.tocando = MARE
  amigos.musicaMudou()
  await vi.advanceTimersByTimeAsync(0)
  expect(ultimo()).toEqual({ estado: 'online', jogo: null, musica: MARE })
  expect(amigos.naTela().musica).toEqual({ mostrar: true, tocando: MARE, escondida: false })

  // Esconder o jogo não esconde a música, e ficar invisível esconde tudo.
  await amigos.mudarModo('sem-jogo')
  expect(ultimo()).toMatchObject({ musica: MARE })
  await amigos.mudarModo('invisivel')
  expect(ultimo()).toEqual({ estado: 'invisivel', jogo: null, musica: null })
  await amigos.mudarModo('visivel')
  expect(criar().naTela().musica.mostrar).toBe(true)

  spotify.tocando = null
  await amigos.mostrarMusica(false)
  expect(ultimo()).toEqual({ estado: 'online', jogo: null, musica: null })
  await vi.advanceTimersByTimeAsync(60_000)
  expect(ultimo()).toEqual({ estado: 'online', jogo: null })
})

it('desligar durante um aviso ainda apaga a música', async () => {
  const amigos = criar()
  await amigos.mostrarMusica(true)
  spotify.tocando = MARE
  let responder = (_: unknown) => {}
  pedir.mockImplementationOnce(() => new Promise((pronto) => (responder = pronto)))
  amigos.ligar(true)
  spotify.tocando = null
  void amigos.mostrarMusica(false)
  responder(resposta)
  await vi.advanceTimersByTimeAsync(0)
  expect(ultimo()).toEqual({ estado: 'online', jogo: null, musica: null })
})

it('ao fechar, só diz que está invisível quem escolheu isso', async () => {
  const amigos = criar()
  amigos.ligar(true)
  await amigos.despedir()
  expect(ultimo()).toEqual({ estado: 'invisivel', jogo: null, saindo: true })
  amigos.ligar(true)
  await amigos.mudarModo('invisivel')
  await amigos.despedir()
  expect(ultimo()).toEqual({ estado: 'invisivel', jogo: null })
})

it('conta um pedido novo uma vez, e não os que já estavam lá', async () => {
  const pessoa = (nome: string) => ({ id: nome, nome, avatar: null })
  const receber = async (...nomes: string[]) => {
    resposta = { ok: true, dados: { ...LISTA, recebidos: nomes.map(pessoa) } }
    amigos.buscarDeNovo()
    await vi.advanceTimersByTimeAsync(0)
    return pediram.splice(0)
  }
  const amigos = criar()
  resposta = { ok: true, dados: { ...LISTA, recebidos: [pessoa('Caio')] } }
  amigos.ligar(true)
  await vi.advanceTimersByTimeAsync(0)
  expect(pediram).toEqual([])

  expect(await receber('Caio', 'Eva')).toEqual(['Eva'])
  expect(await receber('Caio', 'Eva')).toEqual([])
  // Cancelar e pedir de novo não toca sem parar.
  expect(await receber('Caio')).toEqual([])
  expect(await receber('Caio', 'Eva')).toEqual([])
  await receber('Caio')
  await vi.advanceTimersByTimeAsync(10 * 60_000)
  expect(await receber('Caio', 'Eva')).toEqual(['Eva'])

  // Sem internet, a lista não some, e o pedido não volta a ser novo.
  resposta = { ok: false, erro: 'Sem internet.' }
  amigos.buscarDeNovo()
  await vi.advanceTimersByTimeAsync(0)
  expect(await receber('Caio', 'Eva')).toEqual([])
})
