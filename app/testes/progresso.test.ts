import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { conquistasNaTela, contagem, lerProgresso, somarTudo } from '../src/compartilhado/progresso'
import { Progresso, type JogoContado } from '../src/main/progresso'
import { Drive } from '../src/main/saves/drive'
import { criarDrive } from './drive-de-mentira.mjs'

const HORA = 3600
let pasta: string
let nuvem: Awaited<ReturnType<typeof criarDrive>>
beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), 'progresso-'))
  nuvem = await criarDrive()
})
afterEach(() => {
  vi.restoreAllMocks()
  nuvem.fechar()
  rmSync(pasta, { recursive: true, force: true })
})

const jogo = (id: string, nome: string, horas = 0, ultimaVez: string | null = null): JogoContado => ({
  id,
  origem: id.startsWith('gog:') ? 'gog' : 'manual',
  nome,
  segundosJogados: horas * HORA,
  ultimaVez
})

function criarComputador(nome: string, jogos: JogoContado[] = []) {
  const avisos: string[] = []
  const pc = { jogos, avisos, mudou: 0, ligado: true }
  const drive = () =>
    new Drive({
      endereco: nuvem.endereco,
      buscar: fetch,
      renovar: async () => ({ ok: true, dados: { acesso: 'acesso-certo', segundos: 3600 } })
    }, 'x')
  const abrir = () =>
    new Progresso({
      arquivo: join(pasta, `${nome}.json`),
      jogos: () => pc.jogos,
      naBiblioteca: (id) => pc.jogos.some((j) => j.id === id),
      comDrive: async (fazer) => (pc.ligado ? fazer(drive()) : undefined),
      aoMudar: () => pc.mudou++,
      aoDesbloquear: (conquista, qual) => avisos.push(`${conquista} · ${qual}`)
    })
  const progresso = abrir()
  /** Joga como a biblioteca e as sessões fazem: primeiro abre, depois conta o tempo. */
  const jogar = (id: string, horas: number, quando: string, qual = progresso) => {
    const alvo = pc.jogos.find((j) => j.id === id)!
    alvo.ultimaVez = new Date(quando).toISOString()
    qual.registrar(id, new Date(quando))
    alvo.segundosJogados += horas * HORA
    qual.registrar(id, new Date(quando))
  }
  const feitas = (id: string, qual = progresso) => qual.conquistas(id).filter((c) => c.feita).map((c) => c.nome)
  return { pc, avisos, progresso, abrir, jogar, feitas }
}

describe('conquistas do Kymera', () => {
  it('desbloqueia com o tempo e os dias, uma vez só, com data e aviso', () => {
    const { progresso, jogar, feitas, avisos, abrir } = criarComputador('pc', [jogo('a', 'Farol')])
    expect(contagem(progresso.total('a'))).toEqual({ feitas: 0, total: 10 })
    jogar('a', 0.5, '2026-01-01T20:00')
    expect(feitas('a')).toEqual([])
    expect(progresso.conquistas('a')[0]).toMatchObject({ nome: 'Primeiros passos', falta: 'Faltam 30 min', fonte: 'kymera' })
    jogar('a', 0.5, '2026-01-01T21:00')
    jogar('a', 1, '2026-01-02T21:00')
    jogar('a', 1, '2026-01-03T21:00')
    expect(avisos).toEqual(['Primeiros passos · Farol', 'Só mais uma · Farol'])
    expect(progresso.colecao()).toMatchObject([
      { jogo: 'a', nome: 'Primeiros passos', feitaEm: new Date('2026-01-01T21:00').toISOString() },
      { jogo: 'a', nome: 'Só mais uma' }
    ])
    expect(feitas('a', abrir())).toEqual(['Primeiros passos', 'Só mais uma'])
    expect(avisos).toHaveLength(2)
  })

  it('conta a volta depois de 30 dias, mas não antes', () => {
    const { jogar, feitas } = criarComputador('pc', [jogo('a', 'Farol')])
    jogar('a', 0.1, '2026-01-01T20:00')
    jogar('a', 0.1, '2026-01-30T20:00')
    expect(feitas('a')).toEqual([])
    jogar('a', 0.1, '2026-03-02T20:00')
    expect(feitas('a')).toContain('Quanto tempo!')
  })

  it('reconhece as horas de antes sem avisar nem inventar uma data', () => {
    const { progresso, feitas, avisos } = criarComputador('pc', [jogo('a', 'Farol', 12, '2026-01-01T20:00:00.000Z')])
    expect(feitas('a')).toEqual(['Primeiros passos', 'Pegando o jeito', 'Já é de casa'])
    expect(progresso.colecao().every((c) => c.feitaEm === null)).toBe(true)
    expect(avisos).toEqual([])
  })

  it('devolve o progresso a um jogo removido e adicionado de novo', () => {
    const { pc, progresso, jogar, feitas } = criarComputador('pc', [jogo('a', 'Farol')])
    jogar('a', 6, '2026-01-01T20:00')
    pc.jogos = []
    progresso.conferir()
    expect(progresso.colecao()).toEqual([])
    pc.jogos = [jogo('b', 'FAROL™')]
    progresso.conferir()
    expect(progresso.total('b')!.segundos).toBe(6 * HORA)
    expect(feitas('b')).toEqual(['Primeiros passos', 'Pegando o jeito'])
    // A mesma entrada duas vezes não conta as horas em dobro.
    pc.jogos = [...pc.jogos, jogo('c', 'Farol')]
    progresso.conferir()
    expect(progresso.total('b')!.segundos + progresso.total('c')!.segundos).toBe(6 * HORA)
  })

  it('guarda de lado um arquivo ilegível', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(lerProgresso({ computador: 'x', jogos: [{ jogo: 'a' }] })).toEqual({ computador: 'x', jogos: [] })
    expect(lerProgresso('nada')).toBeNull()
  })

  it('não perde o progresso guardado até a 0.33.0 com um tipo que deixou de existir', () => {
    const antigo = { jogo: 'a', chave: 'nome:mare', nome: 'Maré', origem: 'recomp', segundos: HORA, ultimaVez: null, dias: [], feitas: {} }
    expect(lerProgresso({ computador: 'x', jogos: [antigo] })?.jogos).toEqual([{ ...antigo, origem: 'manual' }])
  })
})

describe('Google Drive', () => {
  it('soma os computadores, sem repetir o que já está lá', async () => {
    const sala = criarComputador('sala', [jogo('a', 'Farol')])
    const quarto = criarComputador('quarto', [jogo('z', 'Farol'), jogo('gog:1', 'Maré')])
    sala.jogar('a', 3, '2026-01-01T20:00')
    quarto.jogar('z', 3, '2026-01-02T20:00')
    quarto.jogar('gog:1', 1, '2026-01-02T22:00')
    await sala.progresso.sincronizar()
    await quarto.progresso.sincronizar()
    expect(quarto.progresso.total('z')!.segundos).toBe(6 * HORA)
    // A conquista das 5 horas saiu da soma, então não houve um momento para avisar.
    expect(quarto.feitas('z')).toEqual(['Primeiros passos', 'Pegando o jeito'])
    expect(quarto.avisos).not.toContain('Pegando o jeito · Farol')
    await sala.progresso.sincronizar()
    await sala.progresso.sincronizar()
    expect(sala.progresso.total('a')!.segundos).toBe(6 * HORA)
    const guardados = [...nuvem.arquivos.values()].filter((a) => a.appProperties?.kymera === 'progresso')
    expect(guardados).toHaveLength(2)
    expect(nuvem.copias()).toHaveLength(0)

    // O celular vê a mesma soma.
    const totais = somarTudo(guardados.map((g) => lerProgresso(JSON.parse(g.conteudo.toString()))!))
    expect(totais.map((t) => [t.nome, t.segundos / HORA])).toEqual([['Farol', 6], ['Maré', 1]])
    expect(conquistasNaTela(totais[0]!).filter((c) => c.feita)).toHaveLength(2)

    // Sem internet, continua valendo o que chegou antes.
    sala.pc.ligado = false
    expect(sala.abrir().total('a')!.segundos).toBe(6 * HORA)
  })

  it('não junta contas nem perde o arquivo se um envio parou no meio', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const pc = criarComputador('pc', [jogo('a', 'Farol')])
    pc.jogar('a', 2, '2026-01-01T20:00')
    nuvem.falhas.push({ em: 'PATCH /upload', status: 500, motivo: 'backendError' })
    await expect(pc.progresso.sincronizar()).rejects.toThrow()
    await pc.progresso.sincronizar()
    const guardados = [...nuvem.arquivos.values()].filter((a) => a.appProperties?.kymera === 'progresso')
    expect(guardados).toHaveLength(1)
    expect(JSON.parse(guardados[0]!.conteudo.toString()).jogos).toHaveLength(1)

    pc.pc.jogos = [jogo('b', 'Vila')]
    pc.progresso.usar(join(pasta, 'outra.json'))
    expect(pc.progresso.total('a')).toBeNull()
    expect(JSON.parse(readFileSync(join(pasta, 'pc.json'), 'utf8')).jogos[0].nome).toBe('Farol')
  })
})
