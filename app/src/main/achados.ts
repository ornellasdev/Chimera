import { closeSync, openSync, readSync } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import type { ExecutavelEscolhido, PastaDeJogo } from '../compartilhado/api'
import { sugerirNome } from './comando'
import { simplificar } from './saves/lugares'

const NIVEIS = 4
/** Uma pasta gigante, como a dos documentos, não pode travar a busca. */
const MAIOR_BUSCA = 20_000
const MAXIMO = 12
const PROGRAMAS_DO_LINUX = new Set(['.exe', '.appimage', '.sh', '.x86_64', '.x86'])
/** Programas que acompanham os jogos e não são eles. */
const ACOMPANHANTES =
  /^(unins\d*|setup([-_ ].*)?|install(er)?|vc_?redist.*|dx(web)?setup|dotnet.*|ndp\d.*|oalinst|physx.*|directx.*|ue\w*prereq.*|easyanticheat.*|battleye.*|be_?service.*|cefprocess|notification_helper|quicksfv)$|(crash_?(handler|report|reporter|report_?client|pad|sender)(32|64|_handler)?|redist(_?x?(64|86))?|uninstall(er)?|[-_ ]setup)$/i

/** No Linux, muitos programas não têm extensão. O começo do arquivo diz o que ele é. */
function ehElf(caminho: string): boolean {
  let arquivo: number | undefined
  try {
    arquivo = openSync(caminho, 'r')
    const inicio = Buffer.alloc(18)
    // O tipo 2 é um programa, e o 3 também serve a bibliotecas, que têm a extensão `.so`.
    return readSync(arquivo, inicio, 0, 18, 0) === 18 && inicio.readUInt32BE(0) === 0x7f454c46 && [2, 3].includes(inicio[16]!)
  } catch {
    return false
  } finally {
    if (arquivo !== undefined) closeSync(arquivo)
  }
}

const ehPrograma = (caminho: string, plataforma: NodeJS.Platform) => {
  const extensao = extname(caminho).toLowerCase()
  if (plataforma === 'win32') return extensao === '.exe'
  return PROGRAMAS_DO_LINUX.has(extensao) || (extensao === '' && ehElf(caminho))
}

/** Procura o programa do jogo em uma pasta. Também aceita um arquivo só. Nada é aberto. */
export async function procurarProgramas(caminho: string, plataforma: NodeJS.Platform): Promise<PastaDeJogo> {
  const ehPasta = (await stat(caminho)).isDirectory()
  const raiz = ehPasta ? caminho : dirname(caminho)
  const achados: { caminho: string; nivel: number; tamanho: number }[] = []
  let vistos = 0
  const olhar = async (arquivo: string, nivel: number) => {
    if (ACOMPANHANTES.test(basename(arquivo).replace(/\.\w+$/, '')) || !ehPrograma(arquivo, plataforma)) return
    achados.push({ caminho: arquivo, nivel, tamanho: (await stat(arquivo)).size })
  }
  const entrar = async (pasta: string, nivel: number): Promise<void> => {
    const itens = await readdir(pasta, { withFileTypes: true }).catch(() => [])
    for (const item of itens) {
      if (++vistos > MAIOR_BUSCA) return
      const dentro = join(pasta, item.name)
      if (item.isFile()) await olhar(dentro, nivel)
      else if (item.isDirectory() && nivel < NIVEIS && !item.name.startsWith('.')) await entrar(dentro, nivel + 1)
    }
  }
  if (ehPasta) await entrar(caminho, 0)
  else await olhar(caminho, 0)

  const nomeDaPasta = simplificar(basename(caminho))
  const parece = (arquivo: string) => {
    const nome = simplificar(sugerirNome(arquivo, plataforma))
    return nome !== '' && (nomeDaPasta.includes(nome) || nome.includes(nomeDaPasta)) ? 0 : 1
  }
  achados.sort((a, b) => parece(a.caminho) - parece(b.caminho) || a.nivel - b.nivel || b.tamanho - a.tamanho)
  return {
    pasta: raiz,
    achados: achados.slice(0, MAXIMO).map(({ caminho: c }): ExecutavelEscolhido => {
      const nome = sugerirNome(c, plataforma)
      // Nomes como "game.exe" dizem menos que o da pasta.
      const generico = /^(game|start|launch(er)?|run|play|main|app|bin|jogo)$/i.test(nome)
      return { caminho: c, nomeSugerido: generico && ehPasta ? basename(caminho) : nome }
    })
  }
}

