import { posix, win32 } from 'node:path'

export interface Comando {
  programa: string
  argumentos: string[]
  pasta: string
  /** No Windows, passa os argumentos como estão, porque já vêm com as aspas certas. */
  literal?: boolean
}

/** No Linux, programas de Windows são abertos com o Wine. */
export function montarComando(executavel: string, plataforma: NodeJS.Platform): Comando {
  const caminho = plataforma === 'win32' ? win32 : posix
  const pasta = caminho.dirname(executavel)
  if (plataforma !== 'win32' && executavel.toLowerCase().endsWith('.exe')) {
    return { programa: 'wine', argumentos: [executavel], pasta }
  }
  return { programa: executavel, argumentos: [], pasta }
}

export function sugerirNome(executavel: string, plataforma: NodeJS.Platform): string {
  const caminho = plataforma === 'win32' ? win32 : posix
  return caminho
    .basename(executavel)
    .replace(/\.(exe|appimage|sh|x86_64|x86)$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim()
}

/** Remove o que o AppImage do Kymera acrescenta ao ambiente e que atrapalharia o jogo. */
export function limparAmbiente(ambiente: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const { APPDIR: raiz, APPIMAGE: _a, ARGV0: _b, OWD: _c, ELECTRON_RUN_AS_NODE: _d, ...resto } = ambiente
  if (!raiz) return resto
  for (const nome of ['PATH', 'LD_LIBRARY_PATH', 'XDG_DATA_DIRS', 'GSETTINGS_SCHEMA_DIR']) {
    const valor = resto[nome]
    if (valor === undefined) continue
    const partes = valor.split(':').filter((p) => p && p !== raiz && !p.startsWith(`${raiz}/`))
    if (partes.length > 0) resto[nome] = partes.join(':')
    else delete resto[nome]
  }
  return resto
}
