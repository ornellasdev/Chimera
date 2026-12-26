import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Catalogo, chaveDoJogo, lugaresDoJogo, type JogoInstalado, type Sistema } from '../src/main/saves/lugares'

const catalogo = new Catalogo(join(import.meta.dirname, '../dados/lugares-dos-saves.json'))
const jogo = (dados: Partial<JogoInstalado>): JogoInstalado => ({
  id: 'x',
  origem: 'manual',
  nome: 'Jogo',
  pasta: null,
  prefixo: null,
  ...dados
})
const stardew = jogo({ id: 'steam:413150', origem: 'steam', nome: 'Stardew Valley' })

let casa: string
beforeEach(() => void (casa = mkdtempSync(join(tmpdir(), 'lugares-'))))
afterEach(() => rmSync(casa, { recursive: true, force: true }))

const sistema = (plataforma: NodeJS.Platform, ambiente: NodeJS.ProcessEnv = {}): Sistema => ({
  plataforma,
  casa,
  usuario: 'ana',
  documentos: join(casa, 'OneDrive/Documentos'),
  ambiente
})
const caminhos = (j: JogoInstalado, s: Sistema, raiz: string | null = null) =>
  lugaresDoJogo(j, catalogo.buscar(j), s, raiz).map((l) => join(l.caminho, ...l.partes))

describe('Catalogo', () => {
  it('dá a mesma chave ao mesmo jogo de lojas e pastas diferentes', () => {
    const iguais = [
      stardew,
      jogo({ id: 'gog:1453375253', origem: 'gog', nome: 'Stardew Valley' }),
      jogo({ nome: 'STARDEW VALLEY™' }),
      jogo({ nome: 'Fazendinha', pasta: '/jogos/Stardew Valley/bin/x64' })
    ]
    expect(new Set(iguais.map((j) => chaveDoJogo(j, catalogo.buscar(j))))).toEqual(new Set(['steam:413150']))
  })

  it('não confunde com outro jogo as pastas em que a pessoa junta os dela', () => {
    const doLinux = new Catalogo(join(import.meta.dirname, '../dados/lugares-dos-saves.json'), '/home/ana')
    const daAna = ['/home/ana/Jogos/x', '/home/ana/x', '/home/ana/Downloads/x', '/home/outra/x', '/mnt/dev/Games/x']
    expect(daAna.map((pasta) => doLinux.buscar(jogo({ nome: 'Jogo que não existe', pasta })))).toEqual(daAna.map(() => null))
    const [um, dois] = ['Um jogo meu', 'Outro jogo meu'].map((nome) => jogo({ nome, pasta: '/home/ana/Jogos/x' }))
    expect(chaveDoJogo(um!, doLinux.buscar(um!))).not.toBe(chaveDoJogo(dois!, doLinux.buscar(dois!)))
  })

  it('procura o save de outra edição, ou pelo nome do programa, sem mudar a chave', () => {
    const sunset = jogo({ nome: 'Sea of Stars: Sunset Edition', pasta: '/home/ana/Jogos/sos' })
    expect(catalogo.buscarParecido(sunset)?.nome).toBe('Sea of Stars')
    expect(chaveDoJogo(sunset, catalogo.buscar(sunset))).toBe('nome:seaofstarssunsetedition')
    const parecido = (nome: string, executavel?: string) => catalogo.buscarParecido(jogo({ nome, executavel }))?.nome
    expect(parecido('Elden Ring Deluxe Edition')).toBe('Elden Ring')
    expect(parecido('Stardew Valley v1.6.15')).toBe('Stardew Valley')
    expect(parecido('Meu favorito', '/jogos/x/SeaOfStars.exe')).toBe('Sea of Stars')
    expect(parecido('Meu favorito', '/jogos/x/Launcher.exe')).toBeUndefined()
    expect(catalogo.buscarParecido(jogo({ id: 'steam:1', origem: 'steam', nome: 'Elden Ring Deluxe Edition' }))).toBeNull()
  })

  it('diz o número na Steam pelo nome, pela versão, pela pasta ou pelo programa', () => {
    const iguais = [
      { nome: 'The Plucky Squire' },
      { nome: 'The Plucky Squire v1.0.3' },
      { nome: 'Meu favorito', pasta: '/jogos/Storybook/Binaries/Win64' },
      { nome: 'Meu favorito', executavel: '/jogos/x/ThePluckySquire-Win64-Shipping.exe' }
    ]
    expect(iguais.map((j) => catalogo.naSteam(jogo(j)))).toEqual(iguais.map(() => '1627570'))
    expect(catalogo.naSteam(jogo({ nome: 'Um jogo que não existe' }))).toBeNull()
    // O Call of Duty do Battle.net, com o Warzone, não é o de 2003, que tem o mesmo nome.
    const cod = jogo({ id: 'battlenet:auks', origem: 'battlenet', nome: 'Call of Duty' })
    expect(catalogo.naSteam(cod)).toBe('1938090')
    expect(catalogo.buscar(cod)).toBeNull()
    expect(catalogo.naSteam(jogo({ origem: 'emulador', nome: 'The Plucky Squire' }))).toBeNull()
  })

  it('não adivinha um jogo da Steam pelo nome', () => {
    expect(catalogo.buscar(jogo({ id: 'steam:1', origem: 'steam', nome: 'Stardew Valley' }))).toBeNull()
  })

  it('leva as cópias antigas para a chave que o jogo tem hoje', () => {
    expect(catalogo.chaveAtual('steam:598190')).toBe('steam:367520')
    expect(catalogo.chaveAtual('nome:stardewvalley')).toBe('steam:413150')
    expect(catalogo.chaveAtual('nome:jogoquenaoexiste')).toBe('nome:jogoquenaoexiste')
  })
})

describe('aMaoPelaSteam', () => {
  const daMao = jogo({ id: 'a', nome: 'Stardew Valley' })

  it('acha o jogo adicionado à mão pelo número da Steam', () => {
    expect(catalogo.aMaoPelaSteam('413150', [jogo({ id: 'b', nome: 'Terraria' }), daMao])).toBe(daMao)
  })

  it('não confunde com outro jogo, com um de emulador ou com o da própria Steam', () => {
    expect(catalogo.aMaoPelaSteam('570', [daMao])).toBeNull()
    expect(catalogo.aMaoPelaSteam('413150', [{ ...daMao, origem: 'emulador' }, stardew])).toBeNull()
  })
})

describe('lugaresDoJogo', () => {
  it('usa as pastas do Windows, inclusive as que a pessoa mudou de lugar', () => {
    expect(caminhos(stardew, sistema('win32', { APPDATA: join(casa, 'Roaming') }))).toEqual([
      join(casa, 'Roaming/StardewValley/Saves')
    ])
    const terraria = jogo({ id: 'steam:105600', origem: 'steam' })
    const lista = caminhos(terraria, sistema('win32'), join(casa, 'Steam'))
    expect(lista).toContain(join(casa, 'OneDrive/Documentos/My Games/Terraria'))
    expect(lista).toContain(join(casa, 'Steam/userdata/<storeUserId>/105600/remote/players/*.plr'))
  })

  it('no Linux, usa a pasta do jogo nativo e a do Proton, se ele já rodou', () => {
    const comProton = { ...stardew, prefixo: join(casa, 'compatdata/413150') }
    const nativa = join(casa, '.config/StardewValley/Saves')
    expect(caminhos(comProton, sistema('linux'))).toEqual([nativa])
    const usuario = join(casa, 'compatdata/413150/pfx/drive_c/users/steamuser')
    mkdirSync(usuario, { recursive: true })
    expect(caminhos(comProton, sistema('linux')).sort()).toEqual(
      [nativa, join(usuario, 'AppData/Roaming/StardewValley/Saves')].sort()
    )
  })

  it('chama as mesmas pastas do Windows e do Proton pelo mesmo nome', () => {
    const hollow = jogo({ id: 'steam:367520', origem: 'steam', prefixo: join(casa, 'p') })
    mkdirSync(join(casa, 'p/pfx/drive_c/users/steamuser'), { recursive: true })
    const raizes = (s: Sistema) => new Set(lugaresDoJogo(hollow, catalogo.buscar(hollow), s, null).map((l) => l.raiz))
    expect(raizes(sistema('win32'))).toEqual(new Set(['winLocalAppDataLow']))
    expect(raizes(sistema('linux'))).toEqual(new Set(['winLocalAppDataLow', 'xdgConfig']))
  })
})
