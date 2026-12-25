import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { contagem, feitasNaTela, lerProgresso, somarTudo } from '../src/compartilhado/progresso'
import { jogoComLeitor, lerConquistasDoSave } from '../src/main/conquistas-do-save'
import type { ConquistaNaLoja } from '../src/main/loja-steam'
import { Progresso } from '../src/main/progresso'
import { procurar } from '../src/main/saves/arquivos'
import { VigiaDoSave } from '../src/main/vigia-do-save'

let casa: string
beforeEach(() => {
  casa = mkdtempSync(join(tmpdir(), 'conquistas-'))
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(casa, { recursive: true, force: true })
})

const lugares = () => [{ raiz: 'xdgConfig', caminho: casa, partes: ['StardewValley', 'Saves'], semCaixa: false }]
const fazenda = (nome: string, conquistas: number[], mais = '') => {
  const pasta = join(casa, 'StardewValley/Saves', nome)
  mkdirSync(pasta, { recursive: true })
  const anotadas = conquistas.length > 0 ? `<achievements>${conquistas.map((n) => `<int>${n}</int>`).join('')}</achievements>` : '<achievements />'
  writeFileSync(join(pasta, 'SaveGameInfo'), `<?xml version="1.0"?><Farmer><name>Ana</name>${mais}${anotadas}</Farmer>`)
  // O arquivo inteiro também tem quem só visitou a fazenda.
  writeFileSync(join(pasta, nome), '<SaveGame><farmhands><Farmer><achievements><int>4</int></achievements></Farmer></farmhands></SaveGame>')
}
const provadas = async () => [...((await lerConquistasDoSave('413150', await procurar(lugares(), null))) ?? [])].sort()

it('lê só o que o save prova, juntando as fazendas da pessoa', async () => {
  expect(await lerConquistasDoSave('413150', await procurar(lugares(), null))).toBeNull()
  fazenda('Sol_1', [])
  expect(await provadas()).toEqual([])
  fazenda('Sol_1', [0, 18], '<farmingLevel>10</farmingLevel><deepestMineLevel>119</deepestMineLevel>')
  fazenda('Lua_2', [6], '<deepestMineLevel>120</deepestMineLevel>')
  expect(await provadas()).toEqual(['18', '6', 'Achievement_SingularTalent', 'Achievement_TheBottom', 'a0'])
})

it('só conhece os jogos estudados', () => {
  expect(jogoComLeitor('steam:413150')).toBe('413150')
  expect([jogoComLeitor('steam:1'), jogoComLeitor('nome:x'), jogoComLeitor(null), jogoComLeitor('steam:constructor')]).toEqual([null, null, null, null])
})

const publicada = (id: string): ConquistaNaLoja => ({ id, nome: `Nome ${id}`, descricao: null, icone: null, raridade: 5, secreta: false })
const criarProgresso = (arquivo = 'progresso.json') => {
  const avisos: string[] = []
  const progresso = new Progresso({
    arquivo: join(casa, arquivo),
    jogos: () => [{ id: 'x', origem: 'manual', nome: 'Stardew Valley', segundosJogados: 0, ultimaVez: null }],
    naBiblioteca: () => true,
    comDrive: async () => undefined,
    aoMudar: () => {},
    aoDesbloquear: (conquista) => avisos.push(conquista)
  })
  return { progresso, avisos }
}

it('avisa só das novas, uma vez, e não perde nenhuma se o save sumir', () => {
  const { progresso, avisos } = criarProgresso()
  const lista = ['1', '2', '3'].map(publicada)
  const hoje = new Date('2026-12-25T20:00:00Z')
  progresso.receberDoSave('x', '413150', lista, new Set(['1']), hoje)
  expect(avisos).toEqual([])
  progresso.receberDoSave('x', '413150', lista, new Set(['1', '2', 'sem-par']), hoje)
  progresso.receberDoSave('x', '413150', lista, new Set(['1', '2']), hoje)
  expect(avisos).toEqual(['Nome 2'])
  // A Steam ganhou uma conquista, e o save sumiu.
  progresso.receberDoSave('x', '413150', [...lista, publicada('4')], new Set(), hoje)
  const total = criarProgresso().progresso.total('x')
  expect(contagem(total)).toEqual({ feitas: 2, total: 14 })
  expect(feitasNaTela('x', total)).toMatchObject([
    { nome: 'Nome 1', feitaEm: null, raridade: 5 },
    { nome: 'Nome 2', feitaEm: hoje.toISOString() }
  ])
})

it('soma os computadores e descarta só a parte estragada', () => {
  const registro = { jogo: 'x', chave: 'nome:s', nome: 'S', origem: 'manual', segundos: 60, ultimaVez: null, dias: [], feitas: {} }
  const feita = (feitaEm: string | null) => ({ nome: 'N', descricao: null, icone: null, raridade: null, feitaEm })
  const pc = (computador: string, doSave: unknown) => lerProgresso({ computador, jogos: [{ ...registro, jogo: computador, doSave }] })!
  const [junto] = somarTudo([
    pc('a', { appId: '1', total: 3, feitas: { um: feita('2026-02-01T00:00:00.000Z') } }),
    pc('b', { appId: '1', total: 4, feitas: { um: feita('2026-01-01T00:00:00.000Z'), dois: feita(null) } }),
    pc('c', { appId: '1', total: 'x', feitas: null })
  ])
  expect(junto!.segundos).toBe(180)
  expect(junto!.doSave).toMatchObject({ total: 4, feitas: { um: { feitaEm: '2026-01-01T00:00:00.000Z' }, dois: { feitaEm: null } } })
})

it('percebe o save novo com o jogo aberto, tenta de novo após uma falha e para quando ele fecha', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  fazenda('Sol_1', [])
  const lidos: string[][] = []
  let falhar = false
  const vigia = new VigiaDoSave({
    steamId: () => null,
    intervalo: 10,
    esperaAposFalha: 20,
    aoMudar: async (_, arquivos) => {
      if (falhar) {
        falhar = false
        throw new Error('sem internet')
      }
      lidos.push([...(await lerConquistasDoSave('413150', arquivos))!])
    }
  })
  const vigiados = [{ id: 'x', chave: 'steam:413150', lugares: lugares() }]
  await vigia.vigiar(vigiados, true)
  expect(lidos).toEqual([[]])
  falhar = true
  fazenda('Sol_1', [1])
  await vi.waitFor(() => expect(lidos).toEqual([[], ['1']]))
  await vigia.vigiar(vigiados, false)
  fazenda('Sol_1', [1, 2])
  await new Promise((pronto) => setTimeout(pronto, 60))
  expect(lidos).toHaveLength(2)
  await vigia.vigiar(vigiados, false)
  expect(lidos).toHaveLength(3)
})
