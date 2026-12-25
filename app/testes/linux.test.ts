import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path/posix'
import { describe, expect, it } from 'vitest'
import {
  descobrirSistema,
  descreverFerramentas,
  montarComandoLinux,
  procurarFerramentas,
  type Ferramentas
} from '../src/main/linux'

const NADA: Ferramentas = { umu: false, wine: false, proton: null, desempenho: false, mangohud: false }
const PROTON = '/usr/share/steam/compatibilitytools.d/proton-cachyos-slr'
const CACHYOS: Ferramentas = { umu: true, wine: true, proton: PROTON, desempenho: true, mangohud: false }

const novaPasta = () =>
  mkdtempSync(join(tmpdir().replaceAll('\\', '/'), 'kymera-linux-'))
function programa(pasta: string, nome: string) {
  writeFileSync(join(pasta, nome), '#!/bin/sh\n')
  chmodSync(join(pasta, nome), 0o755)
}
function proton(pasta: string, nome: string) {
  mkdirSync(join(pasta, nome), { recursive: true })
  for (const arquivo of ['proton', 'toolmanifest.vdf']) writeFileSync(join(pasta, nome, arquivo), '')
}

describe('montarComandoLinux', () => {
  it('abre jogos de Windows com o Proton-CachyOS e no modo de desempenho', () => {
    expect(montarComandoLinux('/jogos/Hades.EXE', CACHYOS)).toEqual({
      programa: 'game-performance',
      argumentos: ['umu-run', '/jogos/Hades.EXE'],
      pasta: '/jogos',
      ambiente: { PROTONPATH: PROTON }
    })
  })

  it('abre jogos de Linux direto quando não há modo de desempenho', () => {
    expect(montarComandoLinux('/jogos/celeste', NADA)).toMatchObject({
      programa: '/jogos/celeste',
      argumentos: []
    })
  })

  it('prefere o Wine instalado a baixar um Proton', () => {
    const comando = montarComandoLinux('/jogos/a.exe', { ...NADA, umu: true, wine: true })
    expect(comando.programa).toBe('wine')
    expect(montarComandoLinux('/jogos/a.exe', { ...NADA, umu: true }).programa).toBe('umu-run')
  })

  it('chama o Wine direto quando ele falta, para o erro aparecer', () => {
    expect(montarComandoLinux('/jogos/a.exe', { ...NADA, desempenho: true }).programa).toBe('wine')
  })

  it('mantém no Wine o que foi instalado por ele', () => {
    const prefixo = novaPasta()
    const jogo = join(prefixo, 'drive_c/Jogo/a.exe')
    expect(montarComandoLinux(jogo, CACHYOS)).toMatchObject({
      argumentos: ['wine', jogo],
      ambiente: { WINEPREFIX: prefixo }
    })
  })

  it('usa a mesma pasta do Proton em que o jogo foi instalado', () => {
    const prefixo = novaPasta()
    writeFileSync(join(prefixo, 'tracked_files'), '')
    for (const raiz of [prefixo, join(prefixo, 'pfx')]) {
      const jogo = join(raiz, 'drive_c/Jogo/a.exe')
      expect(montarComandoLinux(jogo, CACHYOS)).toMatchObject({
        argumentos: ['umu-run', jogo],
        ambiente: { WINEPREFIX: prefixo, PROTONPATH: PROTON }
      })
    }
  })
})

describe.skipIf(process.platform === 'win32')('procurarFerramentas', () => {
  it('não encontra nada em um sistema vazio', () => {
    expect(procurarFerramentas({ PATH: novaPasta() }, [novaPasta()])).toEqual(NADA)
  })

  it('descobre a família do sistema', () => {
    const arquivo = join(mkdtempSync(join(tmpdir(), 'sistema-')), 'os-release')
    const ler = (texto: string) => {
      writeFileSync(arquivo, texto)
      return descobrirSistema(arquivo)
    }
    expect(ler('NAME="CachyOS Linux"\nID=cachyos\nID_LIKE=arch\n')).toBe('arch')
    expect(ler('ID=linuxmint\nID_LIKE="ubuntu debian"\nVERSION_ID="22"\n')).toBe('debian')
    expect(ler('ID=ubuntu\n')).toBe('debian')
    expect(ler('ID=fedora\n')).toBe('fedora')
    expect(ler('ID="opensuse-tumbleweed"\nID_LIKE="opensuse suse"\n')).toBe('suse')
    expect(ler('ID=nixos\n')).toBeNull()
    expect(descobrirSistema('/nao/existe')).toBeNull()
  })

  it('abre com o MangoHud só quando a pessoa pediu e ele existe', () => {
    const com = { ...CACHYOS, mangohud: true }
    expect(montarComandoLinux('/jogos/a.sh', com).argumentos).toEqual(['/jogos/a.sh'])
    expect(montarComandoLinux('/jogos/a.sh', CACHYOS, '/c.conf').argumentos).toEqual(['/jogos/a.sh'])
    const comando = montarComandoLinux('/jogos/a.exe', com, '/c.conf')
    expect([comando.programa, ...comando.argumentos]).toEqual(['game-performance', 'mangohud', 'umu-run', '/jogos/a.exe'])
    expect(comando.ambiente).toEqual({ PROTONPATH: PROTON, MANGOHUD_CONFIGFILE: '/c.conf' })
    // Sem o Wine, o comando ainda falha direto, para a pessoa ver o aviso certo.
    expect(montarComandoLinux('/jogos/a.exe', { ...NADA, mangohud: true }, '/c.conf').programa).toBe('wine')
  })

  it('só liga o modo de desempenho se ele puder funcionar', () => {
    const bin = novaPasta()
    programa(bin, 'game-performance')
    expect(procurarFerramentas({ PATH: bin }, []).desempenho).toBe(false)
    programa(bin, 'powerprofilesctl')
    expect(procurarFerramentas({ PATH: bin }, []).desempenho).toBe(true)
  })

  it('escolhe o Proton recomendado pelo CachyOS e respeita o da pessoa', () => {
    const [sistema, casa] = [novaPasta(), novaPasta()]
    proton(sistema, 'proton-cachyos-native')
    proton(casa, 'Proton-CachyOS Latest')
    mkdirSync(join(casa, 'proton-cachyos-incompleto'))
    expect(procurarFerramentas({}, [casa]).proton).toBe(join(casa, 'Proton-CachyOS Latest'))
    proton(casa, 'proton-cachyos-slr')
    expect(procurarFerramentas({}, [sistema, casa]).proton).toBe(join(casa, 'proton-cachyos-slr'))
    expect(procurarFerramentas({ PROTONPATH: 'GE-Proton' }, [sistema]).proton).toBe('GE-Proton')
  })
})

it('descreve o que abre os jogos de Windows', () => {
  expect(descreverFerramentas(CACHYOS)).toEqual({
    jogosDeWindows: 'proton-cachyos-slr',
    modoDesempenho: true
  })
  expect(descreverFerramentas({ ...NADA, wine: true }).jogosDeWindows).toBe('Wine')
  expect(descreverFerramentas(NADA).jogosDeWindows).toBeNull()
})
