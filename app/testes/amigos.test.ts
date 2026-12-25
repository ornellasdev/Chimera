import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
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
let resposta: unknown
const pedir = vi.fn(async (_metodo: string, _caminho: string, _corpo?: unknown): Promise<any> => resposta)

beforeEach(() => {
  vi.useFakeTimers()
  pasta = mkdtempSync(join(tmpdir(), 'amigos-'))
  jogo = null
  longe = false
  emUso = true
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
    longe: () => longe,
    emUso: () => emUso,
    aoMudar: () => {}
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
  amigos.jogoMudou()
  expect(pedir).toHaveBeenCalledTimes(1)

  jogo = FAROL
  longe = true
  amigos.jogoMudou()
  await vi.advanceTimersByTimeAsync(0)
  expect(ultimo()).toEqual({ estado: 'online', jogo: FAROL })
  jogo = null
  amigos.jogoMudou()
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
    jogo: { nome: 'Farol', capa: 'capa://jogo-de-amigo/100' }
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
  expect(ultimo()).toEqual({ estado: 'invisivel', jogo: null })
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
