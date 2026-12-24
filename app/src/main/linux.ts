import { accessSync, constants, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { posix } from 'node:path'
import type { InfoApp } from '../compartilhado/api'
import { SISTEMAS_LINUX, type SistemaLinux } from '../compartilhado/overlay'
import { montarComando, type Comando } from './comando'

/** O que existe neste computador para abrir jogos. */
export interface Ferramentas {
  umu: boolean
  wine: boolean
  /** Pasta do Proton, ou o valor de `PROTONPATH`. `null` se não houver um Proton-CachyOS. */
  proton: string | null
  /** O `game-performance` do CachyOS, que liga o perfil de desempenho enquanto o jogo está aberto. */
  desempenho: boolean
  mangohud: boolean
}

const { basename, delimiter, dirname, join } = posix

export const ehDeWindows = (executavel: string) => /\.exe$/i.test(executavel)

function existePrograma(nome: string, caminhos: string): boolean {
  return caminhos.split(delimiter).some((pasta) => {
    if (!pasta) return false
    const arquivo = join(pasta, nome)
    try {
      accessSync(arquivo, constants.X_OK)
      return statSync(arquivo).isFile()
    } catch {
      return false
    }
  })
}

/** O `slr` vem primeiro: é o que o CachyOS recomenda, por funcionar com mais jogos. */
function encontrarProton(pastas: string[]): string | null {
  const achados = pastas.flatMap((pasta) => {
    try {
      return readdirSync(pasta)
        .filter((nome) => /^proton-cachyos/i.test(nome))
        .sort()
        .map((nome) => join(pasta, nome))
        .filter((p) => existsSync(join(p, 'proton')) && existsSync(join(p, 'toolmanifest.vdf')))
    } catch {
      return []
    }
  })
  return achados.find((p) => basename(p).toLowerCase() === 'proton-cachyos-slr') ?? achados[0] ?? null
}

export function procurarFerramentas(
  ambiente: NodeJS.ProcessEnv,
  pastasProton = [
    '/usr/share/steam/compatibilitytools.d',
    join(homedir(), '.steam/root/compatibilitytools.d'),
    join(homedir(), '.local/share/Steam/compatibilitytools.d')
  ]
): Ferramentas {
  const existe = (nome: string) => existePrograma(nome, ambiente.PATH ?? '')
  return {
    umu: existe('umu-run'),
    wine: existe('wine'),
    proton: ambiente.PROTONPATH || encontrarProton(pastasProton),
    // Sem um destes, o game-performance termina com erro e não abre o jogo.
    desempenho: existe('game-performance') && (existe('powerprofilesctl') || existe('tlpctl')),
    mangohud: existe('mangohud')
  }
}

/** A família do sistema, pelo arquivo que toda distribuição traz: https://www.freedesktop.org/software/systemd/man/os-release.html */
export function descobrirSistema(arquivo = '/etc/os-release'): SistemaLinux | null {
  let texto: string
  try {
    texto = readFileSync(arquivo, 'utf8')
  } catch {
    return null
  }
  const ler = (campo: string) => new RegExp(`^${campo}=["']?([^"'\\n]*)`, 'm').exec(texto)?.[1]?.toLowerCase().split(' ') ?? []
  const nomes = [...ler('ID'), ...ler('ID_LIKE')].map((n) => (n === 'ubuntu' ? 'debian' : n.startsWith('opensuse') ? 'suse' : n))
  return (Object.keys(SISTEMAS_LINUX) as SistemaLinux[]).find((s) => nomes.includes(s)) ?? null
}

/** Sem um Proton instalado, o umu baixaria um. Por isso o Wine, se existir, vem antes. */
const usaUmu = ({ umu, wine, proton }: Ferramentas) => umu && (proton !== null || !wine)

/** Pasta do Windows simulado em que o arquivo está instalado, se for o caso. */
function prefixoDoArquivo(executavel: string): { pasta: string; doProton: boolean } | null {
  const fim = executavel.indexOf('/drive_c/')
  if (fim < 0) return null
  const raiz = executavel.slice(0, fim)
  const pasta = basename(raiz) === 'pfx' ? dirname(raiz) : raiz
  // Só o Proton grava este arquivo.
  return existsSync(join(pasta, 'tracked_files'))
    ? { pasta, doProton: true }
    : { pasta: raiz, doProton: false }
}

function comandoDeWindows(executavel: string, ferramentas: Ferramentas): Comando {
  const pasta = dirname(executavel)
  const prefixo = prefixoDoArquivo(executavel)
  const comUmu: Comando = {
    programa: 'umu-run',
    argumentos: [executavel],
    pasta,
    ambiente: {
      ...(ferramentas.proton && { PROTONPATH: ferramentas.proton }),
      ...(prefixo?.doProton && { WINEPREFIX: prefixo.pasta })
    }
  }
  // Um jogo instalado pelo Wine continua nele, para não perder os saves nem o registro.
  const doWine = prefixo !== null && !prefixo.doProton && ferramentas.wine
  if (usaUmu(ferramentas) && !doWine) return comUmu
  if (prefixo?.doProton && ferramentas.umu) return comUmu
  return {
    programa: 'wine',
    argumentos: [executavel],
    pasta,
    ambiente: doWine ? { WINEPREFIX: prefixo.pasta } : {}
  }
}

/** Com a configuração do MangoHud, o jogo abre com ele. */
export function montarComandoLinux(executavel: string, ferramentas: Ferramentas, mangohud: string | null = null): Comando {
  let comando = ehDeWindows(executavel)
    ? comandoDeWindows(executavel, ferramentas)
    : montarComando(executavel, 'linux')
  // Sem o Wine, o comando precisa falhar direto, para a pessoa ver o aviso certo.
  const falta = comando.programa === 'wine' && !ferramentas.wine
  if (falta) return comando
  if (mangohud && ferramentas.mangohud) {
    comando = {
      ...comando,
      programa: 'mangohud',
      argumentos: [comando.programa, ...comando.argumentos],
      ambiente: { ...comando.ambiente, MANGOHUD_CONFIGFILE: mangohud }
    }
  }
  if (!ferramentas.desempenho) return comando
  return {
    ...comando,
    programa: 'game-performance',
    argumentos: [comando.programa, ...comando.argumentos]
  }
}

/** Pasta do Windows simulado em que um programa de Windows abre, exista ela ou não. */
export function prefixoDoJogo(
  executavel: string,
  ferramentas: Ferramentas,
  ambiente: NodeJS.ProcessEnv,
  casa = homedir()
): string | null {
  if (!ehDeWindows(executavel)) return null
  const comando = comandoDeWindows(executavel, ferramentas)
  const escolhido = comando.ambiente?.WINEPREFIX ?? ambiente.WINEPREFIX
  if (escolhido) return escolhido
  // Sem uma pasta escolhida, cada um usa a sua: https://github.com/Open-Wine-Components/umu-launcher
  return comando.programa === 'umu-run' ? join(casa, 'Games/umu', ambiente.GAMEID || 'umu-default') : join(casa, '.wine')
}

export function descreverFerramentas(ferramentas: Ferramentas): NonNullable<InfoApp['linux']> {
  const { proton, wine, desempenho } = ferramentas
  const comUmu = proton ? basename(proton) : 'Proton (umu-launcher)'
  return {
    jogosDeWindows: usaUmu(ferramentas) ? comUmu : wine ? 'Wine' : null,
    modoDesempenho: desempenho
  }
}
