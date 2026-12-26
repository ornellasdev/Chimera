import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lerBattleNetDoLinux, lerJogosBattleNet, lerJogosDasLojas, lerJogosEpic, lerJogosGog } from '../src/main/lojas'
import { criarBattleNet, criarEpic, criarGog } from './lojas-de-mentira.mjs'

let pasta: string
beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'lojas-'))
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(pasta, { recursive: true, force: true })
})

describe('Epic', () => {
  it('traz só os jogos inteiros que ainda estão no disco', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { manifestos, jogo } = criarEpic(pasta)
    expect(lerJogosEpic(manifestos)).toEqual([
      {
        id: 'epic:Aurora',
        origem: 'epic',
        nome: 'Aurora Ação',
        pasta: jogo,
        endereco:
          'com.epicgames.launcher://apps/espaco%3Aitem%3AAurora?action=launch&silent=true'
      }
    ])
  })

  it('não tem jogos quando a Epic não está instalada', () => {
    expect(lerJogosEpic(join(pasta, 'nada'))).toEqual([])
  })
})

describe('GOG', () => {
  it('traz os jogos do registro, sem extras, com o comando que os abre', () => {
    const jogos = join(pasta, 'Jogos da GOG')
    expect(lerJogosGog(readFileSync(criarGog(pasta), 'utf16le'))).toEqual([
      {
        id: 'gog:111',
        origem: 'gog',
        nome: 'Vale É "II"',
        pasta: join(jogos, 'Vale É'),
        comando: {
          programa: join(jogos, 'Vale É/bin/vale.sh'),
          argumentos: ['-conf "a b"'],
          pasta: join(jogos, 'Vale É/bin'),
          literal: true
        }
      },
      {
        id: 'gog:222',
        origem: 'gog',
        nome: 'Antigo',
        pasta: join(jogos, 'Antigo'),
        comando: {
          programa: join(jogos, 'Antigo/antigo.exe'),
          argumentos: [],
          pasta: join(jogos, 'Antigo'),
          literal: true
        }
      }
    ])
  })

  it('não tem jogos quando a GOG não está no registro', async () => {
    vi.stubEnv('KYMERA_PASTA_EPIC', join(pasta, 'nada'))
    vi.stubEnv('KYMERA_REGISTRO_GOG', join(pasta, 'nada.reg'))
    vi.stubEnv('KYMERA_REGISTRO_BATTLENET', join(pasta, 'nada.reg'))
    expect(await lerJogosDasLojas()).toEqual([])
    vi.unstubAllEnvs()
  })

  // Grava no registro de verdade, então só roda nas máquinas descartáveis do GitHub.
  it.runIf(process.platform === 'win32' && process.env.GITHUB_ACTIONS)('lê o registro do Windows', async () => {
    vi.stubEnv('KYMERA_PASTA_EPIC', join(pasta, 'nada'))
    const chave = 'HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games'
    const programas = 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
    execFileSync('reg', ['import', criarGog(pasta)], { stdio: 'ignore' })
    execFileSync('reg', ['import', criarBattleNet(pasta).registro], { stdio: 'ignore' })
    try {
      expect((await lerJogosDasLojas()).map((j) => j.nome)).toEqual(['Vale É "II"', 'Antigo', 'Call of Duty', 'Jogo Novo'])
    } finally {
      vi.unstubAllEnvs()
      execFileSync('reg', ['delete', chave, '/f'], { stdio: 'ignore' })
      for (const nome of ['Battle.net', 'Call of Duty', 'Jogo Novo', 'Apagado', 'Outro Programa']) {
        execFileSync('reg', ['delete', `${programas}\\${nome}`, '/f'], { stdio: 'ignore' })
      }
    }
  })
})

describe('Battle.net', () => {
  it('traz os jogos que o Battle.net instalou e como pedir para ele abrir', () => {
    const { registro, jogo, programa } = criarBattleNet(pasta)
    expect(lerJogosBattleNet([readFileSync(registro, 'utf16le')])).toEqual([
      {
        id: 'battlenet:auks',
        origem: 'battlenet',
        nome: 'Call of Duty',
        pasta: jogo,
        programa,
        argumentos: ['--exec="launch AUKS"'],
        prefixo: null
      },
      {
        id: 'battlenet:novo_beta',
        origem: 'battlenet',
        nome: 'Jogo Novo',
        pasta: join(pasta, 'Jogos do Battle.net', 'Novo'),
        programa,
        argumentos: [],
        prefixo: null
      }
    ])
  })

  it.skipIf(process.platform === 'win32')('acha no Linux os jogos de cada Windows simulado', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const criar = (prefixo: string, nome: string, uid: string, instalado: string) => {
      mkdirSync(join(prefixo, 'drive_c/ProgramData/Battle.net'), { recursive: true })
      const barras = (texto: string) => texto.replaceAll('\\', '\\\\').replaceAll('"', '\\"')
      const chave = barras(`Software\\Wow6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${nome}`)
      const desinstalar = barras(`"C:\\ProgramData\\Battle.net\\Agent\\Blizzard Uninstaller.exe" --lang=ptBR --uid=${uid} --displayname="x"`)
      writeFileSync(
        join(prefixo, 'system.reg'),
        `WINE REGISTRY Version 2\n\n[${chave}] 1766000000\n#time=1dc\n"DisplayName"="${nome}\\x2122"\n"InstallLocation"="${barras(instalado)}"\n"UninstallString"="${desinstalar}"\n`
      )
    }
    const lutris = join(pasta, 'Games/battlenet')
    const steam = join(pasta, '.local/share/Steam/steamapps/compatdata/4241723544/pfx')
    criar(lutris, 'Diablo IV', 'fenris', 'C:\\Program Files (x86)\\Diablo IV\\')
    criar(steam, 'Overwatch', 'prometheus', 'D:\\Overwatch')
    mkdirSync(join(lutris, 'drive_c/Program Files (x86)/Diablo IV'), { recursive: true })
    mkdirSync(join(steam, 'dosdevices/d:/Overwatch'), { recursive: true })
    // Este tem o Battle.net, mas não terminou de instalar.
    mkdirSync(join(pasta, 'Faugus/novo/drive_c/ProgramData/Battle.net'), { recursive: true })

    expect(lerBattleNetDoLinux(pasta).map(({ nome, pasta, programa, prefixo }) => ({ nome, pasta, programa, prefixo }))).toEqual([
      { nome: 'Diablo IV', pasta: join(lutris, 'drive_c/Program Files (x86)/Diablo IV'), programa: null, prefixo: lutris },
      { nome: 'Overwatch', pasta: join(steam, 'dosdevices/d:/Overwatch'), programa: null, prefixo: steam }
    ])
    expect(lerBattleNetDoLinux(join(pasta, 'nada'))).toEqual([])
  })
})
