import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { procurarProgramas } from '../src/main/achados'
import { Biblioteca } from '../src/main/biblioteca'
import { comRom, descreverEmulador, procurarEmuladores } from '../src/main/emuladores'
import { Catalogo, chaveDoJogo } from '../src/main/saves/lugares'

let pasta: string
beforeEach(() => void (pasta = mkdtempSync(join(tmpdir(), 'kymera-adicionar-'))))
afterEach(() => rmSync(pasta, { recursive: true, force: true }))

function escrever(caminho: string, conteudo: string | Buffer = 'x') {
  const arquivo = join(pasta, caminho)
  mkdirSync(dirname(arquivo), { recursive: true })
  writeFileSync(arquivo, conteudo)
  return arquivo
}
const ELF = Buffer.concat([Buffer.from([0x7f, 0x45, 0x4c, 0x46]), Buffer.alloc(12), Buffer.from([2, 0])])

it('acha o programa do jogo e deixa de lado os que só o acompanham', async () => {
  const jogo = escrever('Farol Livre/bin/FarolLivre.exe')
  const outro = escrever('Farol Livre/editor.exe')
  const crash = escrever('Farol Livre/CrashTeam.exe')
  for (const extra of ['unins000.exe', 'setup_farol_1.2.exe', 'redist/vc_redist.x64.exe', 'UnityCrashHandler64.exe', 'leia.txt']) {
    escrever(`Farol Livre/${extra}`)
  }
  const { achados } = await procurarProgramas(join(pasta, 'Farol Livre'), 'win32')
  expect(achados[0]).toEqual({ caminho: jogo, nomeSugerido: 'FarolLivre' })
  expect(achados.slice(1).map((a) => a.caminho).sort()).toEqual([crash, outro].sort())
})

it('reconhece programas do Linux sem extensão', async () => {
  const jogo = escrever('Órbita/game', ELF)
  escrever('Órbita/LEIAME')
  escrever('Órbita/libsom.so', ELF)
  const achar = async (caminho: string, plataforma: NodeJS.Platform) =>
    (await procurarProgramas(caminho, plataforma)).achados.map((a) => a.caminho)
  expect(await achar(join(pasta, 'Órbita'), 'linux')).toEqual([jogo])
  expect(await achar(join(pasta, 'Órbita'), 'win32')).toEqual([])
})

it('dá o nome da pasta aos programas de nome genérico', async () => {
  // Os nomes vêm de caminhos reais, então a plataforma é a do computador que roda o teste.
  const jogo = escrever('Órbita/game.exe')
  const { achados } = await procurarProgramas(join(pasta, 'Órbita'), process.platform)
  expect(achados).toEqual([{ caminho: jogo, nomeSugerido: 'Órbita' }])
})

it('monta o comando de cada emulador', () => {
  const comando = (emulador: string, plataforma: NodeJS.Platform, nucleo?: string, rom = '/roms/Farol.iso') =>
    comRom({ programa: emulador, argumentos: [], pasta: '/' }, { emulador, rom, nucleo }, plataforma).argumentos
  expect(comando('/usr/bin/retroarch', 'linux', '/n/snes.so')).toEqual(['-L', '/n/snes.so', '/roms/Farol.iso'])
  expect(comando('/x/org.DolphinEmu.dolphin-emu', 'linux')).toEqual(['-b', '-e', '/roms/Farol.iso'])
  expect(comando('/x/outro-emulador', 'linux')).toEqual(['/roms/Farol.iso'])
  // Um emulador de Windows no Linux vê o disco como Z:.
  expect(comando('/x/Cemu.exe', 'linux')).toEqual(['-g', 'Z:\\roms\\Farol.iso'])
  expect(comando('C:\\Emu\\Cemu.exe', 'win32', undefined, 'D:\\Farol.wux')).toEqual(['-g', 'D:\\Farol.wux'])
  expect(descreverEmulador('C:\\Emu\\RetroArch.exe', 'win32')).toMatchObject({ nome: 'RetroArch', pedeNucleo: true })
})

it.skipIf(process.platform === 'win32')('acha os emuladores instalados no Linux', () => {
  chmodSync(escrever('bin/dolphin-emu'), 0o755)
  chmodSync(escrever('bin/dolphin'), 0o755)
  chmodSync(escrever('casa/.local/share/flatpak/exports/bin/io.mgba.mGBA'), 0o755)
  escrever('bin/retroarch')
  const nomes = procurarEmuladores({ PATH: join(pasta, 'bin') }, join(pasta, 'casa')).map((e) => e.nome)
  expect(nomes).toEqual(expect.arrayContaining(['Dolphin', 'mGBA']))
  expect(nomes.filter((n) => n === 'Dolphin')).toHaveLength(1)
})

it('guarda o programa que abre o jogo, aceita bibliotecas antigas e não mistura os saves com os do jogo de PC', () => {
  const arquivo = join(pasta, 'biblioteca.json')
  const b = new Biblioteca(arquivo)
  b.adicionar('Farol', '/roms/farol.sfc', { tipo: 'emulador', emulador: '/usr/bin/retroarch', nucleo: '/n/snes.so' })
  b.adicionar('Maré', '/jogos/mare')
  // Até a 0.33.0, alguns jogos do PC tinham este tipo.
  const salvo = JSON.parse(readFileSync(arquivo, 'utf8'))
  salvo.jogos[1].tipo = 'recomp'
  writeFileSync(arquivo, JSON.stringify(salvo))
  expect(new Biblioteca(arquivo).listar()).toMatchObject([
    { nome: 'Farol', tipo: 'emulador', emulador: '/usr/bin/retroarch', nucleo: '/n/snes.so' },
    { nome: 'Maré', tipo: 'recomp' }
  ])
  const rom = { id: 'a', origem: 'emulador', nome: 'Farol', pasta: '/roms', prefixo: null } as const
  expect(new Catalogo('não é lido').buscar(rom)).toBeNull()
  expect(chaveDoJogo(rom, null)).toBe('emulador:farol')
  expect(chaveDoJogo({ ...rom, origem: 'manual' }, null)).toBe('nome:farol')
})
