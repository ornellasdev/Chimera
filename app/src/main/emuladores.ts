import { accessSync, constants } from 'node:fs'
import { homedir } from 'node:os'
import { posix, win32 } from 'node:path'
import type { EmuladorNaTela } from '../compartilhado/api'
import type { Comando } from './comando'
import { ehDeWindows } from './linux'

interface Conhecido {
  nome: string
  /** Nome do programa, sem extensão, em qualquer sistema. */
  padrao: RegExp
  /** Nomes nas pastas do Linux, inclusive os do Flatpak. */
  noLinux: string[]
  argumentos?: (rom: string, nucleo: string) => string[]
  pedeNucleo?: boolean
}

/** Emuladores que o Kymera reconhece. Os outros recebem só o caminho da ROM. */
const CONHECIDOS: Conhecido[] = [
  {
    nome: 'RetroArch',
    padrao: /^(retroarch|org\.libretro\.retroarch)/i,
    noLinux: ['retroarch', 'org.libretro.RetroArch'],
    argumentos: (rom, nucleo) => ['-L', nucleo, rom],
    pedeNucleo: true
  },
  {
    nome: 'Dolphin',
    padrao: /^(dolphin([-_ ]?emu)?|org\.dolphinemu\.dolphin-emu)$/i,
    // Sem o "-emu", `dolphin` é o gerenciador de arquivos do KDE.
    noLinux: ['dolphin-emu', 'org.DolphinEmu.dolphin-emu'],
    argumentos: (rom) => ['-b', '-e', rom]
  },
  { nome: 'PCSX2', padrao: /^(pcsx2|net\.pcsx2\.pcsx2)/i, noLinux: ['pcsx2-qt', 'pcsx2', 'net.pcsx2.PCSX2'] },
  { nome: 'DuckStation', padrao: /^(duckstation|org\.duckstation)/i, noLinux: ['duckstation-qt', 'org.duckstation.DuckStation'] },
  { nome: 'PPSSPP', padrao: /^(ppsspp|org\.ppsspp)/i, noLinux: ['PPSSPPQt', 'PPSSPPSDL', 'ppsspp', 'org.ppsspp.PPSSPP'] },
  {
    nome: 'RPCS3',
    padrao: /^(rpcs3|net\.rpcs3\.rpcs3)/i,
    noLinux: ['rpcs3', 'net.rpcs3.RPCS3'],
    argumentos: (rom) => ['--no-gui', rom]
  },
  { nome: 'mGBA', padrao: /^(mgba|io\.mgba)/i, noLinux: ['mgba-qt', 'io.mgba.mGBA'] },
  { nome: 'melonDS', padrao: /^(melonds|net\.kuribo64)/i, noLinux: ['melonDS', 'net.kuribo64.melonDS'] },
  { nome: 'Snes9x', padrao: /^(snes9x|com\.snes9x)/i, noLinux: ['snes9x-gtk', 'com.snes9x.Snes9x'] },
  { nome: 'Flycast', padrao: /^(flycast|org\.flycast)/i, noLinux: ['flycast', 'org.flycast.Flycast'] },
  {
    nome: 'Cemu',
    padrao: /^(cemu|info\.cemu)/i,
    noLinux: ['cemu', 'info.cemu.Cemu'],
    argumentos: (rom) => ['-g', rom]
  },
  {
    nome: 'xemu',
    padrao: /^(xemu|app\.xemu)/i,
    noLinux: ['xemu', 'app.xemu.xemu'],
    argumentos: (rom) => ['-dvd_path', rom]
  }
]

const { delimiter, join } = posix

const nomeDoPrograma = (caminho: string, plataforma: NodeJS.Platform) =>
  (plataforma === 'win32' ? win32 : posix).basename(caminho).replace(/\.(exe|appimage|sh)$/i, '')

const reconhecer = (caminho: string, plataforma: NodeJS.Platform) =>
  CONHECIDOS.find(({ padrao }) => padrao.test(nomeDoPrograma(caminho, plataforma)))

export function descreverEmulador(caminho: string, plataforma: NodeJS.Platform): EmuladorNaTela {
  const conhecido = reconhecer(caminho, plataforma)
  return {
    caminho,
    nome: conhecido?.nome ?? nomeDoPrograma(caminho, plataforma),
    pedeNucleo: conhecido?.pedeNucleo ?? false
  }
}

/** Emuladores que o sistema ou o Flatpak instalaram. No Windows, não há um lugar comum a todos. */
export function procurarEmuladores(ambiente: NodeJS.ProcessEnv, casa = homedir()): EmuladorNaTela[] {
  const pastas = [
    ...(ambiente.PATH ?? '').split(delimiter).filter(Boolean),
    '/var/lib/flatpak/exports/bin',
    join(casa, '.local/share/flatpak/exports/bin')
  ]
  return CONHECIDOS.flatMap(({ nome, noLinux, pedeNucleo = false }) => {
    const caminho = noLinux
      .flatMap((programa) => pastas.map((pasta) => join(pasta, programa)))
      .find((arquivo) => {
        try {
          accessSync(arquivo, constants.X_OK)
          return true
        } catch {
          return false
        }
      })
    return caminho ? [{ caminho, nome, pedeNucleo }] : []
  })
}

/** O Wine e o Proton mostram o disco do Linux como `Z:`. */
const noDiscoZ = (caminho: string) => `Z:${caminho.replaceAll('/', '\\')}`

/** Acrescenta a ROM ao comando que abre o emulador. */
export function comRom(
  comando: Comando,
  { emulador, rom, nucleo }: { emulador: string; rom: string; nucleo?: string },
  plataforma: NodeJS.Platform
): Comando {
  const traduzir = plataforma === 'linux' && ehDeWindows(emulador) ? noDiscoZ : (caminho: string) => caminho
  const argumentos = reconhecer(emulador, plataforma)?.argumentos ?? ((r: string) => [r])
  return { ...comando, argumentos: [...comando.argumentos, ...argumentos(traduzir(rom), nucleo ? traduzir(nucleo) : '')] }
}
