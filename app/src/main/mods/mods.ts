import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { copyFile, lstat, mkdir, readdir, realpath, rename, rm, rmdir } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { ApiDosMods, ModEscolhido, ModIncluido, Resultado, ResultadoCom } from '../../compartilhado/api'
import { ErroDeZip, extrair, listarZip } from './zip'
import { t } from '../../compartilhado/idioma'

const LIMITE_DE_ARQUIVOS = 20_000
const LIMITE_DE_BYTES = 20 * 1024 ** 3
const EXEMPLOS = 6
const TEMPORARIO = '.kymera-mod'
/** O que os sistemas deixam nas pastas e nos .zip, e que não é do mod. */
const SUJEIRA = /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$)/i
/** Nomes que o Windows não aceita ou que sairiam da pasta do jogo. */
const PARTE_INVALIDA = /^(\.{0,2}|.*[<>:"|?*\u0000-\u001f].*|.*[. ])$/

/** Uma falha que dá para explicar à pessoa. */
class ErroDeMod extends Error {}

interface Mod {
  id: string
  nome: string
  quando: string
  ligado: boolean
  /** A partir da pasta do jogo, com `/`. `trocou` diz que havia um arquivo do jogo no lugar. */
  arquivos: { caminho: string; sha256: string; trocou: boolean }[]
}

interface Arquivo {
  /** A partir da raiz do mod, com `/`. */
  nome: string
  tamanho: number
  copiar(destino: string): Promise<void>
}

interface Proposta {
  jogo: string
  /** Pasta do jogo. */
  pasta: string
  /** Pasta em que o mod entra, a partir da do jogo. Vazia para a própria. */
  destino: string
  nome: string
  arquivos: Arquivo[]
}

export interface Opcoes {
  /** Onde ficam a lista e as cópias dos arquivos. */
  dados: string
  /** `null` se o jogo não estiver neste computador. */
  pastaDoJogo(jogo: string): string | null
  rodando(jogo: string): Promise<boolean>
  /** Abrem a janela do sistema. */
  escolherZip(): Promise<string | null>
  escolherPasta(titulo: string, comecarEm?: string): Promise<string | null>
}

const existe = (caminho: string) => lstat(caminho).then(() => true, () => false)

async function resumir(caminho: string): Promise<string> {
  const hash = createHash('sha256')
  await pipeline(createReadStream(caminho), hash)
  return hash.digest('hex')
}

/**
 * Acha os nomes que já existem, ainda que com outras maiúsculas. No Linux, um mod feito no Windows pode
 * dizer `data/` onde o jogo tem `Data/`, e as duas pastas não seriam a mesma.
 */
class Nomes {
  private readonly listas = new Map<string, Promise<Map<string, string>>>()

  constructor(private readonly raiz: string) {}

  async real(caminho: string): Promise<string> {
    let atual = ''
    for (const parte of caminho.split('/')) {
      const nomes = await this.listar(atual)
      const nome = nomes.get(parte) ?? nomes.get(parte.toLowerCase()) ?? parte
      atual = atual ? `${atual}/${nome}` : nome
    }
    return atual
  }

  private listar(pasta: string): Promise<Map<string, string>> {
    let lista = this.listas.get(pasta)
    if (!lista) {
      lista = readdir(join(this.raiz, pasta)).then(
        // O nome exato vale antes do que só muda nas maiúsculas.
        (nomes) => new Map([...nomes.map((n) => [n.toLowerCase(), n] as const), ...nomes.map((n) => [n, n] as const)]),
        () => new Map<string, string>()
      )
      this.listas.set(pasta, lista)
    }
    return lista
  }
}

/** Põe mods na pasta dos jogos e sabe desfazer, porque guarda os arquivos que eles trocam. */
export class Mods implements ApiDosMods {
  private readonly lista: string
  private jogos: Record<string, Mod[]> = {}
  private proposta: Proposta | null = null
  /** Uma mudança por vez, para duas não mexerem nos mesmos arquivos. */
  private ocupado = false

  constructor(private readonly opcoes: Opcoes) {
    this.lista = join(opcoes.dados, 'mods.json')
    try {
      this.jogos = JSON.parse(readFileSync(this.lista, 'utf8')) as Record<string, Mod[]>
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.error('Não foi possível ler a lista de mods:', erro)
        // Sem uma cópia, a próxima gravação apagaria o que dá para recuperar.
        if (existsSync(this.lista)) renameSync(this.lista, `${this.lista}.estragado`)
      }
    }
  }

  async ver(jogo: string): Promise<{ instalado: boolean; mods: ModIncluido[] }> {
    return {
      instalado: this.opcoes.pastaDoJogo(jogo) !== null,
      mods: this.doJogo(jogo).map(({ arquivos, ...mod }) => ({ ...mod, arquivos: arquivos.length }))
    }
  }

  escolher(jogo: string, tipo: 'zip' | 'pasta'): Promise<ResultadoCom<{ mod: ModEscolhido | null }>> {
    return this.tentar(async () => {
      const pasta = await this.abrirJogo(jogo)
      const escolhido =
        tipo === 'zip' ? await this.opcoes.escolherZip() : await this.opcoes.escolherPasta(t('Escolher a pasta do mod'))
      if (!escolhido) return { mod: null }
      const arquivos = tipo === 'zip' ? await lerDoZip(escolhido) : await lerDaPasta(escolhido, pasta)
      if (arquivos.length === 0) throw new ErroDeMod('Não há nenhum arquivo aí dentro.')
      const nome = basename(escolhido).replace(/\.zip$/i, '')
      this.proposta = { jogo, pasta, destino: '', nome, arquivos }
      return { mod: await this.mostrar(this.proposta) }
    })
  }

  escolherDestino(): Promise<ResultadoCom<{ mod: ModEscolhido | null }>> {
    return this.tentar(async () => {
      const { proposta } = this
      if (!proposta) throw new ErroDeMod('Escolha o mod de novo.')
      const escolhida = await this.opcoes.escolherPasta(t('Escolher a pasta em que o mod entra'), join(proposta.pasta, proposta.destino))
      if (!escolhida) return { mod: null }
      const destino = relative(await realpath(proposta.pasta), await realpath(escolhida))
      if (isAbsolute(destino) || destino.split(sep)[0] === '..') throw new ErroDeMod('Escolha uma pasta que esteja dentro da pasta do jogo.')
      this.proposta = { ...proposta, destino: destino.split(sep).join('/') }
      return { mod: await this.mostrar(this.proposta) }
    })
  }

  incluir(nome: string): Promise<Resultado> {
    return this.mudar(async () => {
      const { proposta } = this
      if (!proposta) throw new ErroDeMod('Escolha o mod de novo.')
      const { jogo, pasta } = proposta
      const id = randomUUID()
      const mod: Mod = {
        id,
        nome: nome.trim().slice(0, 80) || proposta.nome,
        quando: new Date().toISOString(),
        ligado: false,
        arquivos: []
      }
      const novos = this.guardados(id, 'mod')
      let preservarBackup = false
      try {
        // Tudo é copiado antes de a pasta do jogo mudar, porque o .zip pode estar estragado.
        for (const [caminho, arquivo] of await this.caminhos(proposta)) {
          const copia = join(novos, caminho)
          await mkdir(dirname(copia), { recursive: true })
          await arquivo.copiar(copia)
          mod.arquivos.push({ caminho, sha256: await resumir(copia), trocou: false })
        }
        await this.por(jogo, pasta, mod, () => {
          preservarBackup = true
        })
      } catch (erro) {
        if (!preservarBackup) await rm(join(this.opcoes.dados, 'mods', id), { recursive: true, force: true }).catch(() => {})
        throw erro
      }
      this.jogos[jogo] = [...this.doJogo(jogo), mod]
      this.salvar()
      if (this.proposta === proposta) this.proposta = null
    }, this.proposta?.jogo)
  }

  ligar(jogo: string, id: string, ligado: boolean): Promise<Resultado> {
    return this.mudar(async () => {
      const mod = this.achar(jogo, id)
      if (mod.ligado === ligado) return
      const pasta = await this.abrirJogo(jogo)
      if (ligado) await this.por(jogo, pasta, mod)
      else await this.tirar(pasta, mod)
      this.salvar()
    }, jogo)
  }

  remover(jogo: string, id: string): Promise<Resultado> {
    return this.mudar(async () => {
      const mod = this.achar(jogo, id)
      const pasta = this.opcoes.pastaDoJogo(jogo)
      // Se o jogo foi desinstalado, só falta esquecer o mod.
      if (mod.ligado && pasta && (await existe(pasta))) await this.tirar(pasta, mod)
      this.jogos[jogo] = this.doJogo(jogo).filter((m) => m !== mod)
      this.salvar()
      await rm(join(this.opcoes.dados, 'mods', id), { recursive: true, force: true })
    }, jogo)
  }

  /** Copia o mod para o jogo, guardando antes o que havia no lugar. Se algo falhar, tudo volta. */
  private async por(jogo: string, pasta: string, mod: Mod, aoFalharDevolucao?: () => void): Promise<void> {
    const outros = new Map(
      this.doJogo(jogo)
        .filter((m) => m.ligado && m !== mod)
        .flatMap((m) => m.arquivos.map((a) => [a.caminho.toLowerCase(), m.nome] as const))
    )
    for (const { caminho } of mod.arquivos) {
      const outro = outros.get(caminho.toLowerCase())
      if (outro) throw new ErroDeMod(`Este mod mexe nos mesmos arquivos de “${outro}”. Desligue o outro antes.`)
    }
    const antes = this.guardados(mod.id, 'jogo')
    await rm(antes, { recursive: true, force: true })
    const postos: Mod['arquivos'] = []
    try {
      for (const arquivo of mod.arquivos) {
        const destino = join(pasta, arquivo.caminho)
        await this.conferirPasta(pasta, destino)
        arquivo.trocou = await existe(destino)
        if (arquivo.trocou) {
          const copia = join(antes, arquivo.caminho)
          await mkdir(dirname(copia), { recursive: true })
          await copyFile(destino, copia)
        }
        await copyFile(join(this.guardados(mod.id, 'mod'), arquivo.caminho), destino + TEMPORARIO)
        postos.push(arquivo)
        await rename(destino + TEMPORARIO, destino)
      }
    } catch (erro) {
      for (const { caminho } of mod.arquivos) await rm(join(pasta, caminho) + TEMPORARIO, { force: true }).catch(() => {})
      try {
        await this.devolver(pasta, mod, postos)
      } catch (falha) {
        aoFalharDevolucao?.()
        console.error('Devolver mod:', falha)
      }
      throw erro
    }
    mod.ligado = true
  }

  private async tirar(pasta: string, mod: Mod): Promise<void> {
    await this.devolver(pasta, mod, mod.arquivos)
    mod.ligado = false
  }

  /** Um arquivo que mudou depois do mod fica como está: a loja pode ter atualizado o jogo. */
  private async devolver(pasta: string, mod: Mod, arquivos: Mod['arquivos']): Promise<void> {
    const pastas = new Set<string>()
    for (const { caminho, sha256, trocou } of arquivos) {
      const atual = join(pasta, caminho)
      const doMod = (await existe(atual)) && (await resumir(atual)) === sha256
      const copia = join(this.guardados(mod.id, 'jogo'), caminho)
      if (doMod && trocou) {
        await copyFile(copia, atual + TEMPORARIO)
        await rename(atual + TEMPORARIO, atual)
      } else if (doMod) {
        await rm(atual, { force: true })
        for (let p = dirname(caminho); p !== '.'; p = dirname(p)) pastas.add(p)
      }
    }
    // Das mais fundas para as mais rasas. As que têm outros arquivos ficam.
    for (const p of [...pastas].sort((a, b) => b.length - a.length)) await rmdir(join(pasta, p)).catch(() => {})
  }

  /** Cria a pasta do arquivo sem sair da do jogo, nem por um atalho que exista dentro dela. */
  private async conferirPasta(pasta: string, destino: string): Promise<void> {
    let existente = dirname(destino)
    while (!(await existe(existente))) {
      const pai = dirname(existente)
      if (pai === existente) break
      existente = pai
    }
    const fora = relative(await realpath(pasta), await realpath(existente))
    if (isAbsolute(fora) || fora.split(sep)[0] === '..') throw new ErroDeMod('Esse mod tentaria gravar fora da pasta do jogo.')
    await mkdir(dirname(destino), { recursive: true })
    if (await lstat(destino).then((i) => !i.isFile(), () => false)) {
      throw new ErroDeMod('Esse mod tem um arquivo no lugar de uma pasta do jogo. Confira a pasta em que ele entra.')
    }
  }

  private async mostrar(proposta: Proposta): Promise<ModEscolhido> {
    const caminhos = [...(await this.caminhos(proposta)).keys()]
    let troca = 0
    for (const caminho of caminhos) if (await existe(join(proposta.pasta, caminho))) troca++
    return {
      nome: proposta.nome,
      arquivos: caminhos.length,
      tamanho: proposta.arquivos.reduce((soma, a) => soma + a.tamanho, 0),
      destino: join(proposta.pasta, proposta.destino),
      troca,
      exemplos: caminhos.slice(0, EXEMPLOS)
    }
  }

  /** Onde cada arquivo entra, a partir da pasta do jogo. */
  private async caminhos({ pasta, destino, arquivos }: Proposta): Promise<Map<string, Arquivo>> {
    const nomes = new Nomes(pasta)
    const caminhos = new Map<string, Arquivo>()
    for (const arquivo of arquivos) {
      caminhos.set(await nomes.real(destino ? `${destino}/${arquivo.nome}` : arquivo.nome), arquivo)
    }
    return caminhos
  }

  private doJogo(jogo: string): Mod[] {
    return Object.hasOwn(this.jogos, jogo) ? this.jogos[jogo]! : []
  }

  private achar(jogo: string, id: string): Mod {
    const mod = this.doJogo(jogo).find((m) => m.id === id)
    if (!mod) throw new ErroDeMod('Esse mod não está mais na lista.')
    return mod
  }

  private async abrirJogo(jogo: string): Promise<string> {
    const pasta = this.opcoes.pastaDoJogo(jogo)
    if (!pasta || !(await existe(pasta))) throw new ErroDeMod('Instale o jogo neste computador para usar mods.')
    return pasta
  }

  private guardados(id: string, quais: 'mod' | 'jogo'): string {
    return join(this.opcoes.dados, 'mods', id, quais)
  }

  private salvar(): void {
    writeFileSync(`${this.lista}.tmp`, JSON.stringify(this.jogos, null, 2))
    renameSync(`${this.lista}.tmp`, this.lista)
  }

  private async mudar(fazer: () => Promise<void>, jogo?: string): Promise<Resultado> {
    if (this.ocupado) return { ok: false, erro: 'O Kymera ainda está mexendo em outro mod.' }
    this.ocupado = true
    const resultado = await this.tentar(async () => {
      if (jogo && (await this.opcoes.rodando(jogo))) throw new ErroDeMod('Feche o jogo antes de mexer nos mods.')
      await fazer()
      return {}
    })
    this.ocupado = false
    return resultado
  }

  private async tentar<T extends object>(fazer: () => Promise<T>): Promise<ResultadoCom<T>> {
    try {
      return { ok: true, ...(await fazer()) }
    } catch (erro) {
      return { ok: false, erro: explicar(erro) }
    }
  }
}

function explicar(erro: unknown): string {
  if (erro instanceof ErroDeMod || erro instanceof ErroDeZip) return erro.message
  console.error('Mods:', erro)
  const { code } = erro as NodeJS.ErrnoException
  if (code === 'ENOSPC') return 'Não há espaço no disco. Nada mudou no jogo.'
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') return 'O sistema não deixou mexer na pasta do jogo.'
  if (code === 'EBUSY') return 'Um arquivo do jogo está em uso. Feche o jogo e tente de novo.'
  return 'Não foi possível mexer no mod.'
}

/** Confere os caminhos e os limites antes de qualquer cópia. */
function conferir(arquivos: Arquivo[]): Arquivo[] {
  const doMod = arquivos.filter((a) => !SUJEIRA.test(a.nome))
  if (doMod.some((a) => a.nome.split('/').some((p) => PARTE_INVALIDA.test(p)))) {
    throw new ErroDeMod('Esse mod tem arquivos com nomes que o Kymera não aceita.')
  }
  if (doMod.length > LIMITE_DE_ARQUIVOS || doMod.reduce((soma, a) => soma + a.tamanho, 0) > LIMITE_DE_BYTES) {
    throw new ErroDeMod('Esse mod passa de 20 mil arquivos ou de 20 GB.')
  }
  return doMod
}

async function lerDoZip(caminho: string): Promise<Arquivo[]> {
  const entradas = await listarZip(caminho)
  return conferir(
    entradas.map((e) => ({ nome: e.nome, tamanho: e.tamanho, copiar: (destino) => extrair(caminho, e, destino) }))
  )
}

async function lerDaPasta(raiz: string, jogo: string): Promise<Arquivo[]> {
  const dentro = relative(await realpath(jogo), await realpath(raiz))
  const contem = relative(await realpath(raiz), await realpath(jogo))
  const separadas = (r: string) => isAbsolute(r) || r.split(sep)[0] === '..'
  if (!separadas(dentro) || !separadas(contem)) throw new ErroDeMod('Escolha a pasta do mod, e não a do jogo.')
  const arquivos: Arquivo[] = []
  const juntar = async (pasta: string, antes: string): Promise<void> => {
    for (const item of await readdir(pasta, { withFileTypes: true })) {
      const caminho = join(pasta, item.name)
      // Os atalhos ficam de fora, porque podem levar a qualquer lugar do computador.
      if (item.isDirectory()) await juntar(caminho, `${antes}${item.name}/`)
      else if (item.isFile()) {
        const { size } = await lstat(caminho)
        arquivos.push({ nome: antes + item.name, tamanho: size, copiar: (destino) => copyFile(caminho, destino) })
        if (arquivos.length > LIMITE_DE_ARQUIVOS) conferir(arquivos)
      }
    }
  }
  await juntar(raiz, '')
  return conferir(arquivos)
}
