import { expect, it, vi } from 'vitest'
import { Atualizacao, ErroAtualizacao, type Motor } from '../src/main/atualizacao'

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
