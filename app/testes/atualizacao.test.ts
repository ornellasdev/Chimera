import { afterEach, expect, it, vi } from 'vitest'
import { Atualizacao, ErroAtualizacao, INTERVALO_PROCURA_MS, type Motor, type VersaoNova } from '../src/main/atualizacao'

function preparar(trocas: Partial<Motor> = {}, jogoAberto = false) {
  const motor: Motor = {
    pedeSenha: true,
    procurar: async () => ({ versao: '9.0.0', notas: '# 9.0.0\n\n- Uma coisa\n- Outra\n' }),
    baixar: async (aoProgredir) => aoProgredir(42.7),
    instalar: async () => {},
    ...trocas
  }
  const estados: string[] = []
  const atualizacao: Atualizacao = new Atualizacao({
    motor,
    jogoAberto: () => jogoAberto,
    aoMudar: () => estados.push(atualizacao.naTela().estado)
  })
  return { atualizacao, estados }
}

it('procura, baixa e instala', async () => {
  const { atualizacao, estados } = preparar()
  await atualizacao.procurar()
  expect(atualizacao.naTela()).toMatchObject({ versao: '9.0.0', novidades: ['Uma coisa', 'Outra'] })
  await atualizacao.baixar()
  expect(atualizacao.naTela().progresso).toBe(42)
  expect(await atualizacao.instalar()).toEqual({ ok: true })
  expect(estados).toEqual([
    'procurando',
    'disponivel',
    'baixando',
    'baixando',
    'pronta',
    'instalando'
  ])
})

afterEach(() => vi.useRealTimers())

it('verifica de novo só depois da espera, e nunca antes da busca da abertura', async () => {
  vi.useFakeTimers()
  const procurar = vi.fn(async () => null)
  const { atualizacao } = preparar({ procurar })
  await atualizacao.procurarDeNovo()
  expect(procurar).not.toHaveBeenCalled()
  await atualizacao.procurar()
  vi.advanceTimersByTime(4 * 60_000)
  await atualizacao.procurarDeNovo()
  expect(procurar).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(60_000)
  await atualizacao.procurarDeNovo()
  expect(procurar).toHaveBeenCalledTimes(2)
})

it('só avisa com a janela na busca da abertura ou na que a pessoa pede', async () => {
  vi.useFakeTimers()
  let nova: VersaoNova | null = null
  const { atualizacao, estados } = preparar({ procurar: async () => nova })
  const rotina = async () => {
    vi.advanceTimersByTime(INTERVALO_PROCURA_MS)
    await atualizacao.procurarDeNovo()
  }
  await atualizacao.procurar()
  nova = { versao: '9.0.0', notas: '' }
  await rotina()
  expect(atualizacao.naTela()).toMatchObject({ estado: 'disponivel', versao: '9.0.0', avisar: false })

  // O botão da versão continua na tela durante as próximas buscas.
  estados.length = 0
  await rotina()
  expect(estados).toEqual(['disponivel'])
  await atualizacao.procurar()
  expect(atualizacao.naTela().avisar).toBe(true)
  await rotina()
  expect(atualizacao.naTela().avisar).toBe(true)
  nova = { versao: '9.0.1', notas: '' }
  await rotina()
  expect(atualizacao.naTela()).toMatchObject({ versao: '9.0.1', avisar: false })
})

it('não desfaz um download que começou no meio de uma busca de rotina', async () => {
  vi.useFakeTimers()
  const { atualizacao } = preparar()
  await atualizacao.procurar()
  vi.advanceTimersByTime(INTERVALO_PROCURA_MS)
  const busca = atualizacao.procurarDeNovo()
  await atualizacao.baixar()
  await busca
  expect(atualizacao.naTela().estado).toBe('pronta')
})

it('não faz nada em uma cópia que não se atualiza', async () => {
  const atualizacao = new Atualizacao({ motor: null, jogoAberto: () => false, aoMudar: () => {} })
  await atualizacao.procurar()
  expect(atualizacao.naTela().estado).toBe('indisponivel')
})

it('volta ao passo anterior quando algo falha', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const semInternet = async () => {
    throw new Error('sem internet')
  }
  const procura = preparar({ procurar: semInternet }).atualizacao
  expect((await procura.procurar()).ok).toBe(false)
  expect(procura.naTela().estado).toBe('parada')

  const download = preparar({ baixar: semInternet }).atualizacao
  await download.procurar()
  expect((await download.baixar()).ok).toBe(false)
  expect(download.naTela().estado).toBe('disponivel')
})

it('explica quando a senha não é informada e deixa tentar de novo', async () => {
  const instalar = async () => {
    throw new ErroAtualizacao('A senha não foi informada. Nada mudou.')
  }
  const { atualizacao } = preparar({ instalar })
  await atualizacao.procurar()
  await atualizacao.baixar()
  expect(await atualizacao.instalar()).toMatchObject({ erro: 'A senha não foi informada. Nada mudou.' })
  expect(atualizacao.naTela().estado).toBe('pronta')
})

it('não reinicia com um jogo aberto', async () => {
  const instalar = vi.fn()
  const { atualizacao } = preparar({ instalar }, true)
  await atualizacao.procurar()
  await atualizacao.baixar()
  expect((await atualizacao.instalar()).ok).toBe(false)
  expect(instalar).not.toHaveBeenCalled()
})
