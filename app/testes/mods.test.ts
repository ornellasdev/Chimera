import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Mods } from '../src/main/mods/mods'
import { criarZip } from '../src/main/saves/zip'

let raiz = ''
let jogo = ''
let rodando = false
let zip: string | null = null
let pasta: string | null = null

const gravar = (caminho: string, texto: string) => {
  mkdirSync(dirname(caminho), { recursive: true })
  writeFileSync(caminho, texto)
}
const ler = (caminho: string) => readFileSync(join(jogo, caminho), 'utf8')
const abrir = () =>
  new Mods({
    dados: join(raiz, 'dados'),
    pastaDoJogo: (id) => (id === 'farol' ? jogo : null),
    rodando: async () => rodando,
    escolherZip: async () => zip,
    escolherPasta: async () => pasta
  })
const fazerZip = async (nome: string, arquivos: Record<string, string>) => {
  zip = join(raiz, nome)
  writeFileSync(zip, await criarZip(Object.entries(arquivos).map(([n, t]) => ({ nome: n, dados: Buffer.from(t) }))))
}
const incluir = async (mods: Mods, nome: string, arquivos: Record<string, string>) => {
  await fazerZip(`${nome}.zip`, arquivos)
  expect(await mods.escolher('farol', 'zip')).toMatchObject({ ok: true })
  return mods.incluir(nome)
}

beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), 'kymera-mods-'))
  jogo = join(raiz, 'jogo')
  mkdirSync(join(raiz, 'dados'))
  gravar(join(jogo, 'Data/mapa.txt'), 'original')
  gravar(join(jogo, 'jogo.exe'), 'programa')
  rodando = false
  zip = null
  pasta = null
})

describe('mods', () => {
  it('mostra o que vai mudar, inclui, desliga, liga e remove sem perder nada do jogo', async () => {
    let mods = abrir()
    await fazerZip('Ilha nova.zip', { 'data/mapa.txt': 'do mod', 'data/ilha/a.txt': 'ilha', '__MACOSX/x': '', 'data/.DS_Store': '' })
    expect(await mods.escolher('farol', 'zip')).toEqual({
      ok: true,
      // O mod diz `data`, e o jogo tem `Data`.
      mod: { nome: 'Ilha nova', arquivos: 2, tamanho: 10, destino: jogo, troca: 1, exemplos: ['Data/mapa.txt', 'Data/ilha/a.txt'] }
    })
    expect(ler('Data/mapa.txt')).toBe('original')
    expect(await mods.incluir('  ')).toEqual({ ok: true })
    expect([ler('Data/mapa.txt'), ler('Data/ilha/a.txt')]).toEqual(['do mod', 'ilha'])
    expect(readdirSync(jogo).sort()).toEqual(['Data', 'jogo.exe'])

    // A lista continua depois de fechar o Kymera.
    mods = abrir()
    const { mods: lista } = await mods.ver('farol')
    expect(lista).toMatchObject([{ nome: 'Ilha nova', ligado: true, arquivos: 2 }])
    const { id } = lista[0]!
    expect(await mods.ligar('farol', id, false)).toEqual({ ok: true })
    expect(ler('Data/mapa.txt')).toBe('original')
    expect(existsSync(join(jogo, 'Data/ilha'))).toBe(false)
    expect(await mods.ligar('farol', id, true)).toEqual({ ok: true })
    expect(ler('Data/mapa.txt')).toBe('do mod')
    expect(await mods.remover('farol', id)).toEqual({ ok: true })
    expect(ler('Data/mapa.txt')).toBe('original')
    expect((await mods.ver('farol')).mods).toEqual([])
    expect(readdirSync(join(raiz, 'dados/mods'))).toEqual([])
  })

  it('inclui uma pasta em outra pasta do jogo', async () => {
    const mods = abrir()
    pasta = join(raiz, 'meu mod')
    gravar(join(pasta, 'mapa.txt'), 'da pasta')
    symlinkSync(join(raiz, 'dados'), join(pasta, 'atalho'))
    expect(await mods.escolher('farol', 'pasta')).toMatchObject({ mod: { arquivos: 1, troca: 0 } })
    pasta = raiz
    expect(await mods.escolherDestino()).toMatchObject({ ok: false, erro: /dentro da pasta do jogo/ })
    pasta = join(jogo, 'Data')
    expect(await mods.escolherDestino()).toMatchObject({ mod: { troca: 1, exemplos: ['Data/mapa.txt'] } })
    await mods.incluir('Meu')
    expect(ler('Data/mapa.txt')).toBe('da pasta')
    pasta = jogo
    expect(await mods.escolher('farol', 'pasta')).toMatchObject({ ok: false, erro: /não a do jogo/ })
  })

  it('não deixa dois mods ligados no mesmo arquivo', async () => {
    const mods = abrir()
    expect(await incluir(mods, 'Um', { 'Data/mapa.txt': 'um' })).toEqual({ ok: true })
    expect(await incluir(mods, 'Dois', { 'DATA/MAPA.txt': 'dois' })).toMatchObject({ ok: false, erro: /“Um”/ })
    expect(ler('Data/mapa.txt')).toBe('um')
    await mods.ligar('farol', (await mods.ver('farol')).mods[0]!.id, false)
    expect(await incluir(mods, 'Dois', { 'Data/mapa.txt': 'dois' })).toEqual({ ok: true })
    expect(await mods.ligar('farol', (await mods.ver('farol')).mods[0]!.id, true)).toMatchObject({ ok: false, erro: /“Dois”/ })
    await mods.remover('farol', (await mods.ver('farol')).mods[1]!.id)
    expect(ler('Data/mapa.txt')).toBe('original')
  })

  it('deixa como está o arquivo que a loja atualizou depois', async () => {
    const mods = abrir()
    await incluir(mods, 'Um', { 'Data/mapa.txt': 'um' })
    writeFileSync(join(jogo, 'Data/mapa.txt'), 'versão nova do jogo')
    await mods.remover('farol', (await mods.ver('farol')).mods[0]!.id)
    expect(ler('Data/mapa.txt')).toBe('versão nova do jogo')
  })

  it('recusa caminhos que sairiam da pasta do jogo', async () => {
    const mods = abrir()
    for (const nome of ['../fora.txt', 'a/../../fora.txt', '/etc/x', 'C:/x', '..\\fora.txt', 'a//b']) {
      await fazerZip('mau.zip', { [nome]: 'x' })
      expect(await mods.escolher('farol', 'zip'), nome).toMatchObject({ ok: false, erro: /nomes que o Kymera não aceita/ })
    }
    symlinkSync(raiz, join(jogo, 'saida'))
    expect(await incluir(mods, 'Atalho', { 'jogo.exe': 'mudado', 'saida/fora.txt': 'x' })).toMatchObject({ ok: false, erro: /fora da pasta do jogo/ })
    expect(existsSync(join(raiz, 'fora.txt'))).toBe(false)
    // O que já tinha sido trocado volta.
    expect(ler('jogo.exe')).toBe('programa')
    expect(readdirSync(join(raiz, 'dados/mods'))).toEqual([])
  })

  it('explica as falhas e não mexe com o jogo aberto', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const mods = abrir()
    expect(await mods.escolher('farol', 'zip')).toEqual({ ok: true, mod: null })
    expect(await mods.escolher('outro', 'zip')).toMatchObject({ ok: false, erro: /Instale o jogo/ })
    expect(await mods.ver('outro')).toEqual({ instalado: false, mods: [] })
    zip = join(raiz, 'texto.zip')
    writeFileSync(zip, 'isto não é um zip, mas tem mais de vinte e duas letras')
    expect(await mods.escolher('farol', 'zip')).toMatchObject({ ok: false, erro: /não é um \.zip/ })
    await fazerZip('estragado.zip', { 'a.txt': 'conteúdo do mod' })
    const bytes = readFileSync(zip)
    bytes[40]! ^= 0xff
    writeFileSync(zip, bytes)
    await mods.escolher('farol', 'zip')
    expect(await mods.incluir('x')).toMatchObject({ ok: false, erro: /estragado/ })
    expect(existsSync(join(jogo, 'a.txt'))).toBe(false)
    rodando = true
    expect(await incluir(mods, 'x', { 'a.txt': 'x' })).toMatchObject({ ok: false, erro: /Feche o jogo/ })
  })

  // O zip do sistema grava arquivos sem compressão, pastas e comentários, que o do Kymera não usa.
  it.skipIf(process.platform === 'win32')('abre um .zip feito por outro programa', async () => {
    const mods = abrir()
    const origem = join(raiz, 'origem')
    gravar(join(origem, 'Data/novo.txt'), 'a'.repeat(5000))
    gravar(join(origem, 'Data/vazio.txt'), '')
    zip = join(raiz, 'outro.zip')
    const codigo = `import zipfile,sys
z=zipfile.ZipFile(sys.argv[1],'w')
z.mkdir('Data') if hasattr(z,'mkdir') else None
z.write(sys.argv[2]+'/Data/novo.txt','Data/novo.txt',zipfile.ZIP_STORED)
z.write(sys.argv[2]+'/Data/vazio.txt','Data/vazio.txt',zipfile.ZIP_DEFLATED)
z.comment=b'feito por outro programa'
z.close()`
    execFileSync('python3', ['-c', codigo, zip, origem])
    expect(await mods.escolher('farol', 'zip')).toMatchObject({ ok: true, mod: { arquivos: 2 } })
    expect(await mods.incluir('Outro')).toEqual({ ok: true })
    expect([ler('Data/novo.txt').length, ler('Data/vazio.txt')]).toEqual([5000, ''])
  })
})
