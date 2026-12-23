import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Conta } from '../src/main/conta'
import { criarServidor } from './servidor-de-mentira.mjs'

let pasta: string
let arquivo: string
let servidor: Awaited<ReturnType<typeof criarServidor>>

beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), 'conta-'))
  arquivo = join(pasta, 'conta.json')
  servidor = await criarServidor()
})
afterEach(() => {
  vi.restoreAllMocks()
  servidor.fechar()
  rmSync(pasta, { recursive: true, force: true })
})

const inverter = async (texto: string) => [...texto].reverse().join('')

function criar(abrirNavegador: (endereco: string) => Promise<void> = async (e) => void fetch(e)) {
  return new Conta({
    arquivo,
    servidor: servidor.endereco,
    cofre: { cifrar: inverter, decifrar: inverter },
    abrirNavegador,
    aoMudar: () => {}
  })
}

it('entra, guarda a sessão cifrada e continua na próxima vez', async () => {
  expect(await criar().entrar()).toEqual({ ok: true })
  expect(readFileSync(arquivo, 'utf8')).not.toContain('sessao-certa')

  const outra = criar()
  await outra.carregar()
  expect(outra.naTela()).toMatchObject({ nome: 'Ana', entrando: false, jogosPrivados: false })
  expect(outra.jogos).toHaveLength(7)
  expect(await outra.atualizar()).toEqual({ ok: true })
})

it('avisa quando o código não serve', async () => {
  const conta = criar(async (endereco) => {
    const porta = new URL(endereco).searchParams.get('porta')
    void fetch(`http://127.0.0.1:${porta}/?codigo=errado`)
  })
  expect(await conta.entrar()).toEqual({ ok: false, erro: 'O login venceu.' })
  expect(conta.naTela()).toMatchObject({ nome: null, entrando: false })
})

it('um login novo cancela o anterior, e cancelar não é erro', async () => {
  const conta = criar(async () => {})
  const primeiro = conta.entrar()
  const segundo = conta.entrar()
  expect(await primeiro).toEqual({ ok: true })
  expect(conta.naTela().entrando).toBe(true)
  conta.cancelar()
  expect(await segundo).toEqual({ ok: true })
  expect(conta.naTela()).toMatchObject({ nome: null, entrando: false })
})

it('mantém os dados sem servidor, mas sai quando a sessão vence', async () => {
  const conta = criar()
  await conta.entrar()
  const salvo = JSON.parse(readFileSync(arquivo, 'utf8'))
  writeFileSync(arquivo, JSON.stringify({ ...salvo, token: await inverter('vencida') }))

  const vencida = criar()
  await vencida.carregar()
  expect(await vencida.atualizar()).toEqual({ ok: false, erro: 'Entre de novo com a Steam.' })
  expect(vencida.conectada).toBe(false)
  expect(existsSync(arquivo)).toBe(false)

  servidor.fechar()
  expect((await conta.atualizar()).ok).toBe(false)
  expect(conta.jogos).toHaveLength(7)
})

it('ignora um arquivo estragado', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  writeFileSync(arquivo, '{')
  const conta = criar()
  await conta.carregar()
  expect(conta.conectada).toBe(false)
})
