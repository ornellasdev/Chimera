import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Biblioteca } from '../src/main/biblioteca'

let pasta: string
let arquivo: string

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'biblioteca-'))
  arquivo = join(pasta, 'biblioteca.json')
})
afterEach(() => rmSync(pasta, { recursive: true, force: true }))

const primeiro = (b: Biblioteca) => b.listar()[0]!

describe('Biblioteca', () => {
  it('abre arquivos da versão anterior e guarda as escolhas da Steam', () => {
    const jogo = {
      id: 'a',
      nome: 'Celeste',
      executavel: '/jogos/celeste',
      segundosJogados: 1,
      ultimaVez: null,
      adicionadoEm: '2026-01-01T00:00:00.000Z'
    }
    writeFileSync(arquivo, JSON.stringify({ versao: 1, jogos: [jogo] }))
    const b = new Biblioteca(arquivo)
    expect(b.listar()).toEqual([jogo])
    expect(b.steam.ativa).toBe(false)

    b.ativarSteam()
    b.ocultarSteam('100')
    b.registrarAberturaSteam('200', new Date('2026-01-02T03:04:05Z'))
    const relida = new Biblioteca(arquivo)
    expect(relida.listar()).toEqual([jogo])
    expect(relida.steam).toEqual({
      ativa: true,
      ocultos: ['100'],
      abertos: { '200': '2026-01-02T03:04:05.000Z' }
    })

    relida.ativarSteam()
    expect(relida.steam.ocultos).toEqual([])
  })

  it('guarda as horas e as escolhas dos jogos da Epic e da GOG', () => {
    const b = new Biblioteca(arquivo)
    expect(b.lojas.ativa).toBe(false)
    b.ativarLojas()
    b.ocultarDaLoja('gog:1')
    const quando = new Date('2026-01-02T03:04:05Z')
    b.registrarTempo('epic:A', 30, quando)
    b.registrarTempo('epic:A', 60, quando)

    const relida = new Biblioteca(arquivo)
    expect(relida.lojas).toEqual({
      ativa: true,
      ocultos: ['gog:1'],
      uso: { 'epic:A': { segundosJogados: 90, ultimaVez: '2026-01-02T03:04:05.000Z' } }
    })
    relida.ativarLojas()
    expect(relida.lojas.ocultos).toEqual([])
    expect(relida.lojas.uso['epic:A']?.segundosJogados).toBe(90)
  })

  it('guarda os jogos entre uma abertura e outra', () => {
    const b = new Biblioteca(arquivo)
    expect(b.adicionar('  Celeste ', '/jogos/celeste')).toEqual({ ok: true })
    b.registrarTempo(primeiro(b).id, 90, new Date('2026-01-02T03:04:05Z'))

    expect(primeiro(new Biblioteca(arquivo))).toMatchObject({
      nome: 'Celeste',
      executavel: '/jogos/celeste',
      segundosJogados: 90,
      ultimaVez: '2026-01-02T03:04:05.000Z'
    })
  })

  it('recusa nome vazio e arquivo repetido', () => {
    const b = new Biblioteca(arquivo)
    expect(b.adicionar('   ', '/a').ok).toBe(false)
    b.adicionar('A', '/a')
    expect(b.adicionar('Outro', '/a')).toMatchObject({ ok: false, erro: expect.stringContaining('"A"') })
    expect(b.listar()).toHaveLength(1)
  })

  it('renomeia e remove', () => {
    const b = new Biblioteca(arquivo)
    b.adicionar('A', '/a')
    const { id } = primeiro(b)
    b.renomear(id, 'B')
    expect(primeiro(b).nome).toBe('B')
    expect(b.remover(id)).toEqual({ ok: true })
    expect(b.remover(id).ok).toBe(false)
    expect(new Biblioteca(arquivo).listar()).toEqual([])
  })

  it('guarda os favoritos e esquece o do jogo removido', () => {
    const b = new Biblioteca(arquivo)
    b.adicionar('A', '/a')
    const { id } = primeiro(b)
    b.favoritar(id, true)
    b.favoritar(id, true)
    b.favoritar('steam:100', true)
    expect(new Biblioteca(arquivo).favoritos).toEqual([id, 'steam:100'])
    b.remover(id)
    expect(b.favoritos).toEqual(['steam:100'])
    b.favoritar('steam:100', false)
    expect(new Biblioteca(arquivo).favoritos).toEqual([])
  })

  it('guarda uma cópia quando o arquivo está corrompido', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    writeFileSync(arquivo, '{"jogos":[{"id":1}]}')
    const b = new Biblioteca(arquivo)
    expect(b.listar()).toEqual([])
    b.adicionar('A', '/a')
    const copia = readdirSync(pasta).find((n) => n.includes('.com-erro-'))
    expect(readFileSync(join(pasta, copia!), 'utf8')).toBe('{"jogos":[{"id":1}]}')
  })
})
