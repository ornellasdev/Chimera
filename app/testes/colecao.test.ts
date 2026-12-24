import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ResultadoConquistas } from '../src/compartilhado/api'
import { Colecao } from '../src/main/colecao'

let pasta: string
beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'colecao-'))
})
afterEach(() => rmSync(pasta, { recursive: true, force: true }))

const LISTA: ResultadoConquistas = {
  ok: true,
  conquistas: [
    { nome: 'Luz', descricao: 'Acenda.', icone: null, feita: true, feitaEm: '2026-01-01', raridade: null },
    { nome: 'Mar', descricao: null, icone: null, feita: false, feitaEm: null, raridade: null },
    { nome: null, descricao: null, icone: null, feita: false, feitaEm: null, raridade: null }
  ]
}

const VINTE = Array.from({ length: 20 }, (_, i) => ({ appId: String(i + 1), feitas: 1 }))

function criar(listar = vi.fn(async (_: string): Promise<ResultadoConquistas> => LISTA)) {
  const raridades = vi.fn(async () => new Map([['Luz', 8.2]]))
  const arquivo = join(pasta, 'conquistas.json')
  return { colecao: new Colecao({ arquivo, listar, raridades, aoMudar: () => {} }), listar, raridades, arquivo }
}

it('guarda só as feitas, com a raridade, e não repete o que já tem', async () => {
  const { colecao } = criar()
  await colecao.sincronizar([{ appId: '1', feitas: 1 }, { appId: '2', feitas: 0 }])
  const outra = criar()
  expect(outra.colecao.doJogo('1')).toEqual([
    { nome: 'Luz', descricao: 'Acenda.', icone: null, feitaEm: '2026-01-01', raridade: 8.2 }
  ])
  await outra.colecao.sincronizar([{ appId: '1', feitas: 1 }])
  expect(outra.listar).not.toHaveBeenCalled()
  await outra.colecao.sincronizar([{ appId: '1', feitas: 2 }])
  expect(outra.listar).toHaveBeenCalledTimes(1)
})

it('tenta a raridade de novo quando a Steam não responde', async () => {
  const { colecao, listar, raridades } = criar()
  raridades.mockRejectedValueOnce(new Error('fora do ar'))
  await colecao.sincronizar([{ appId: '1', feitas: 1 }])
  expect(colecao.doJogo('1')[0]?.raridade).toBeNull()
  await colecao.sincronizar([{ appId: '1', feitas: 1 }])
  expect(colecao.doJogo('1')[0]?.raridade).toBe(8.2)
  expect(listar).toHaveBeenCalledTimes(2)
})

it('não espera a Steam em cada jogo quando ela não responde', async () => {
  const { colecao, listar, raridades } = criar()
  raridades.mockRejectedValue(new Error('fora do ar'))
  await colecao.sincronizar(VINTE)
  // Os primeiros já estavam a caminho.
  expect(raridades.mock.calls.length).toBeLessThan(10)
  expect(listar).toHaveBeenCalledTimes(20)
  expect(colecao.doJogo('20')).toHaveLength(1)
})

it('mostra o primeiro jogo sem esperar os outros', async () => {
  const aoMudar = vi.fn()
  const listar = async (appId: string) => (appId === '1' ? LISTA : new Promise<ResultadoConquistas>(() => {}))
  const raridades = async () => new Map<string, number>()
  const colecao = new Colecao({ arquivo: join(pasta, 'conquistas.json'), listar, raridades, aoMudar })
  void colecao.sincronizar(['1', '2'].map((appId) => ({ appId, feitas: 1 })))
  await vi.waitFor(() => expect(aoMudar).toHaveBeenCalled())
  expect(colecao.doJogo('1')).toHaveLength(1)
})

it('para depois de três falhas seguidas', async () => {
  const { colecao, listar } = criar(vi.fn(async () => ({ ok: false as const, erro: 'x' })))
  await colecao.sincronizar(VINTE)
  expect(listar.mock.calls.length).toBeLessThan(10)
})

it('busca alguns jogos ao mesmo tempo e conta o andamento', async () => {
  let abertos = 0
  let maximo = 0
  const { colecao } = criar(
    vi.fn(async () => {
      maximo = Math.max(maximo, ++abertos)
      await new Promise((pronto) => setTimeout(pronto, 2))
      abertos--
      return LISTA
    })
  )
  const andamento: number[] = []
  await colecao.sincronizar(VINTE, (feitos, total) => {
    andamento.push(feitos)
    expect(total).toBe(20)
  })
  expect(maximo).toBe(6)
  expect(andamento).toEqual(Array.from({ length: 21 }, (_, i) => i))
})

it('sair apaga tudo e descarta a busca em andamento', async () => {
  let responder!: (r: ResultadoConquistas) => void
  const { colecao, arquivo } = criar(vi.fn(() => new Promise<ResultadoConquistas>((r) => (responder = r))))
  const busca = colecao.sincronizar([{ appId: '1', feitas: 1 }])
  colecao.apagar()
  responder(LISTA)
  await busca
  expect(colecao.doJogo('1')).toEqual([])
  expect(existsSync(arquivo)).toBe(false)
})
