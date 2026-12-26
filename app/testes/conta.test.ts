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

function criar(
  abrirNavegador: (endereco: string) => Promise<void> = async (e) => void fetch(e),
  aoMudar = () => {},
  aoReceberJogos = () => {},
  buscar?: (url: string, opcoes: RequestInit) => Promise<Response>
) {
  return new Conta({
    arquivo,
    servidor: servidor.endereco,
    cofre: { cifrar: inverter, decifrar: inverter },
    abrirNavegador,
    buscar,
    aoMudar,
    aoReceberJogos
  })
}

it('usa o transporte de rede fornecido ao buscar as formas de entrar', async () => {
  const buscar = vi.fn(async (url: string) => {
    expect(url).toBe(`${servidor.endereco}/entrar/opcoes`)
    return new Response(JSON.stringify({ provedores: ['steam'], drive: false }), {
      headers: { 'content-type': 'application/json' }
    })
  })
  const conta = criar(undefined, undefined, undefined, buscar)

  await conta.buscarProvedores()

  expect(buscar).toHaveBeenCalledOnce()
  expect(conta.naTela().provedores).toEqual(['steam'])
})

it('entra, guarda a sessão cifrada e continua na próxima vez', async () => {
  expect(await criar().entrar('steam')).toEqual({ ok: true })
  expect(readFileSync(arquivo, 'utf8')).not.toContain('sessao-certa')

  const outra = criar()
  await outra.carregar()
  expect(outra.naTela()).toMatchObject({ nome: 'Ana', entrando: false, jogosPrivados: false })
  expect(outra.jogos).toHaveLength(7)
  expect(await outra.atualizar()).toEqual({ ok: true })
})

it('entra mesmo sem a Steam entregar os jogos, e os busca de novo', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    servidor.steamFora = true
    const aoReceberJogos = vi.fn()
    const conta = criar(undefined, undefined, aoReceberJogos)
    expect(await conta.entrar('steam')).toEqual({ ok: true })
    expect(conta.naTela()).toMatchObject({ nome: 'Ana', jogosPrivados: false })
    expect(conta.jogos).toEqual([])
    // Depois do login, a falha continua sendo avisada.
    expect((await conta.atualizar()).ok).toBe(false)

    await vi.advanceTimersByTimeAsync(60_000)
    await vi.waitFor(() => expect(vi.getTimerCount()).toBeGreaterThan(0))
    expect(aoReceberJogos).not.toHaveBeenCalled()
    servidor.steamFora = false
    await vi.advanceTimersByTimeAsync(60_000)
    await vi.waitFor(() => expect(aoReceberJogos).toHaveBeenCalledOnce())
    expect(conta.jogos).toHaveLength(7)
  } finally {
    vi.useRealTimers()
  }
})

it('entra com um código por e-mail, escolhe o nome e liga a Steam sem trocar de conta', async () => {
  const conta = criar()
  await conta.buscarProvedores()
  // O aplicativo ignora uma forma de entrar que ele não conhece.
  expect(conta.naTela().provedores).toEqual(['steam', 'google', 'epic', 'email'])
  expect((await conta.entrarComEmail('123456')).ok).toBe(false)
  expect(conta.naTela().humano).toMatch(/\/verificar\?em=app$/)
  expect((await conta.pedirCodigoEmail('ana@exemplo.com', null)).ok).toBe(false)
  expect(await conta.pedirCodigoEmail('ana@exemplo.com', 'email-1')).toEqual({ ok: true })
  expect(await conta.entrarComEmail('000000')).toEqual({ ok: false, erro: 'Código errado ou vencido.' })
  expect(await conta.entrarComEmail('123456')).toEqual({ ok: true })
  expect(conta.naTela()).toMatchObject({ nome: 'Jogador', semNome: true, jogosPrivados: false })
  expect(conta.steamId).toBeNull()
  await conta.escolherNome('Aninha')
  expect(conta.naTela()).toMatchObject({ nome: 'Aninha', semNome: false })

  await conta.entrar('steam')
  expect(conta.naTela().logins.map((l) => l.provedor)).toEqual(['email', 'steam'])
  expect(conta.jogos).toHaveLength(7)
  await conta.atualizarConquistas()
  expect(await conta.desligarLogin('steam')).toEqual({ ok: true })
  expect(conta.jogos).toEqual([])
  expect(conta.conquistas('100')).toBeNull()
})

it('muda o perfil na conta e troca o endereço da foto', async () => {
  const conta = criar()
  await conta.entrar('steam')
  expect(conta.naTela()).toMatchObject({ avatar: null, fotoEscolhida: false, descricao: '', fundo: null })
  expect(await conta.editarPerfil({ descricao: 'Oi', fundo: 'steam:100', foto: 'abc' })).toEqual({ ok: true })
  expect(conta.naTela()).toMatchObject({ nome: 'Ana', avatar: 'capa://conta/1', fotoEscolhida: true, descricao: 'Oi', fundo: 'steam:100' })
  expect(conta.avatar).toBe('https://foto.exemplo/foto/1')
  expect(await conta.editarPerfil({ nome: 'falhe' })).toMatchObject({ ok: false, erro: 'Não deu.' })
  await conta.editarPerfil({ foto: null })
  expect(conta.naTela()).toMatchObject({ avatar: null, fotoEscolhida: false, descricao: 'Oi' })
})

it('só junta duas contas depois de a pessoa confirmar', async () => {
  const conta = criar()
  await conta.entrar('steam')
  expect((await conta.juntar()).ok).toBe(false)
  expect(await conta.entrar('epic')).toMatchObject({ ok: false, juntar: true })
  expect(conta.naTela().logins).toHaveLength(1)
  expect(await conta.juntar()).toEqual({ ok: true })
  expect(conta.naTela().logins.map((l) => l.provedor)).toEqual(['steam', 'epic'])
  expect((await conta.juntar()).ok).toBe(false)
})

it('busca as conquistas dos jogos jogados e só repete o que mudou', async () => {
  const conta = criar()
  await conta.entrar('steam')
  await conta.atualizarConquistas()
  // Maré nunca foi jogado, e a Steam tem uma segunda chance de responder sobre o 703.
  expect(servidor.consultas).toEqual([['100', '700', '701', '702', '703', '704'], ['703']])
  expect(conta.conquistas('100')).toEqual({ feitas: 12, total: 40 })
  expect(conta.conquistas('702')).toBeNull()
  expect(conta.conquistas('703')).toBeNull()

  // Depois de fechar, falta só o jogo que a Steam não respondeu e o que ganhou horas.
  const salvo = JSON.parse(readFileSync(arquivo, 'utf8'))
  salvo.conquistas['704'].minutosJogados -= 1
  writeFileSync(arquivo, JSON.stringify(salvo))
  const outra = criar()
  await outra.carregar()
  expect(await outra.atualizar()).toEqual({ ok: true })
  expect(outra.conquistas('100')).toEqual({ feitas: 12, total: 40 })
  await outra.atualizarConquistas()
  expect(servidor.consultas[2]).toEqual(['703', '704'])
})

it('mostra que está abrindo a conta e só libera o nível com todas as conquistas contadas', async () => {
  const telas: string[] = []
  const conta = criar(undefined, () => {
    const { nome, abrindo, nivelPronto } = conta.naTela()
    telas.push([nome, abrindo && 'abrindo', nivelPronto && 'nível', conta.conquistas('100')?.feitas].filter(Boolean).join(' '))
  })
  await conta.entrar('steam')
  expect(telas).toEqual(['nível', 'abrindo nível', 'Ana', 'Ana'])
  telas.length = 0
  const andamento: number[][] = []
  await conta.atualizarConquistas((...passo) => andamento.push(passo))
  expect(telas).toEqual(['Ana 12', 'Ana nível 12'])
  expect(andamento).toEqual([[0, 6], [5, 6], [5, 6]])

  const outra = criar()
  await outra.carregar()
  expect(outra.naTela().nivelPronto).toBe(true)
})

it('sem resposta do servidor, mostra o nível com o que já sabe', async () => {
  const conta = criar()
  await conta.entrar('steam')
  servidor.fechar()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await conta.atualizarConquistas()
  expect(conta.naTela().nivelPronto).toBe(true)
})

it('lista as conquistas de um jogo, só com a conta ligada', async () => {
  const conta = criar()
  expect((await conta.listarConquistas('100')).ok).toBe(false)
  await conta.entrar('steam')
  const resultado = await conta.listarConquistas('100')
  expect(resultado.ok && resultado.conquistas).toHaveLength(3)
  servidor.fechar()
  expect((await conta.listarConquistas('100')).ok).toBe(false)
})

it('lê a conta salva por uma versão sem conquistas', async () => {
  const conta = criar()
  await conta.entrar('steam')
  const { conquistas: _, ...antiga } = JSON.parse(readFileSync(arquivo, 'utf8'))
  writeFileSync(arquivo, JSON.stringify(antiga))
  const nova = criar()
  await nova.carregar()
  expect(nova.conectada).toBe(true)
  expect(nova.conquistas('100')).toBeNull()
})

it('avisa quando o código não serve', async () => {
  const conta = criar(async (endereco) => {
    const porta = new URL(endereco).searchParams.get('porta')
    void fetch(`http://127.0.0.1:${porta}/?codigo=errado`)
  })
  expect(await conta.entrar('steam')).toEqual({ ok: false, erro: 'O login venceu.' })
  expect(conta.naTela()).toMatchObject({ nome: null, entrando: false })
})

it('um login novo cancela o anterior, e cancelar não é erro', async () => {
  const conta = criar(async () => {})
  const primeiro = conta.entrar('steam')
  const segundo = conta.entrar('steam')
  expect(await primeiro).toEqual({ ok: true })
  expect(conta.naTela().entrando).toBe(true)
  conta.cancelar()
  expect(await segundo).toEqual({ ok: true })
  expect(conta.naTela()).toMatchObject({ nome: null, entrando: false })
})

it('mantém os dados sem servidor, mas sai quando a sessão vence', async () => {
  const conta = criar()
  await conta.entrar('steam')
  const salvo = JSON.parse(readFileSync(arquivo, 'utf8'))
  writeFileSync(arquivo, JSON.stringify({ ...salvo, token: await inverter('vencida') }))

  const vencida = criar()
  await vencida.carregar()
  expect(await vencida.atualizar()).toEqual({ ok: false, erro: 'Entre de novo na sua conta.' })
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

it('pede o Google Drive só para quem entrou, e aceita a pessoa desistir', async () => {
  const conta = criar()
  await conta.buscarProvedores()
  expect(conta.temDrive).toBe(true)
  expect((await conta.ligarDrive()).ok).toBe(false)
  await conta.entrar('steam')
  expect(await conta.ligarDrive()).toEqual({
    ok: true,
    dados: { acesso: 'acesso-certo', segundos: 3600, renovacao: 'renovacao-certa' }
  })
  const parada = criar(async () => {})
  await parada.carregar()
  const pedido = parada.ligarDrive()
  setTimeout(() => parada.cancelar(), 100)
  expect(await pedido).toEqual({ ok: true, dados: null })
})
