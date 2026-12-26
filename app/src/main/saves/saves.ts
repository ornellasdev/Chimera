import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import type { ApiDosSaves, Resultado, SaveNaTela, SavesNaTela } from '../../compartilhado/api'
import type { AcessoAoDrive, Cofre, Resposta } from '../conta'
import { CLARO, escolherClara, procurarOndeGravou } from './aprender'
import { desempacotar, empacotar, ErroDeSave, Leitor, procurar, trocar, type Save } from './arquivos'
import { atuais, comparar, maisNova, mostrarCopias, porJogo, sobrando, type Copia } from './copias'
import { Drive, ErroDoDrive } from './drive'
import {
  chaveDoJogo,
  lugaresDoJogo,
  ondeAprender,
  RAIZ_ESCOLHIDA,
  type Catalogo,
  type JogoInstalado,
  type Lugar,
  type Sistema
} from './lugares'

/** Alguns jogos ainda gravam depois de a janela fechar. */
const ESPERA_AO_FECHAR_MS = 5_000
const TENTATIVAS = 3
const VALIDADE_DA_LISTA_MS = 5 * 60_000
const MAXIMO_DE_SUGESTOES = 3
const OK: Resultado = { ok: true }

/** O que fica guardado por conta neste computador. */
interface Dados {
  /** Id sorteado, que separa este computador dos outros da mesma pessoa. */
  computador: string
  automatico: boolean
  /** Permissão do Drive, protegida pelo cofre do sistema. */
  drive: string | null
  email: string | null
  jogos: Record<
    string,
    {
      /** Hora da cópia mais nova que este computador já levou em conta. */
      ate?: string
      pasta?: string
      /** O jogo fechou e o backup ainda não terminou. */
      pendente?: boolean
      /** O jogo foi jogado, e nenhum save apareceu. A pessoa é avisada uma vez. */
      semSave?: boolean
      /** Pastas em que o jogo gravou, quando não dá para saber qual é a do save. */
      sugestoes?: string[]
      /** A pessoa já respondeu. O Kymera não muda mais a pasta sozinho. */
      naoAprender?: boolean
    }
  >
}

/** Conta aberta. Uma tarefa que já começou termina no Drive dela, mesmo que a pessoa troque. */
interface Perfil {
  arquivo: string
  dados: Dados
  drive: Drive | null
  copias: Copia[]
  /** Hora da última lista recebida do Drive. */
  listadoEm: number
  livre: number | null
}

interface Local {
  jogo: JogoInstalado
  nome: string
  lugares: Lugar[]
  save: Save | null
  noRegistro: boolean
  erro: string | null
}

export interface SaveNaoGuardado {
  chave: string
  nome: string
  /** `null` quando falta a pessoa dizer em que pasta o save está. */
  erro: string | null
  /** Há pastas para a pessoa escolher. */
  duvida?: boolean
}

interface Opcoes {
  /** Arquivo da conta aberta, ou `null` se ninguém entrou. */
  arquivo(): string | null
  cofre: Cofre
  catalogo: Catalogo
  sistema: Sistema
  nomeDoComputador: string
  /** Pasta em que fica o save anterior de cada restauração. */
  reservas: string
  jogos(): JogoInstalado[]
  raizDaSteam(): string | null
  steamId(): string | null
  rodando(id: string): Promise<boolean>
  conta: {
    readonly temDrive: boolean | null
    ligarDrive(): Promise<Resposta<AcessoAoDrive | null>>
    cancelar(): void
    pedirComSessao<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  }
  enderecoDoDrive?: string
  buscar(url: string, opcoes?: RequestInit): Promise<Response>
  escolherPasta(): Promise<string | null>
  aoMudar(saves: SavesNaTela): void
  /** O jogo fechou, e o save dele não foi guardado. */
  aoNaoGuardar?(aviso: SaveNaoGuardado): void
  esperar?(ms: number): Promise<void>
}

const MENSAGENS: Record<string, string> = {
  EACCES: 'O Kymera não tem permissão para mexer na pasta do save.',
  EPERM: 'O Kymera não conseguiu mexer no save. Feche o jogo e tente de novo.',
  EBUSY: 'O save está em uso. Feche o jogo e tente de novo.',
  ENOSPC: 'O disco está cheio. Nada foi trocado.'
}

function lerDados(arquivo: string): Dados {
  const novos: Dados = { computador: randomUUID(), automatico: true, drive: null, email: null, jogos: {} }
  if (!existsSync(arquivo)) return novos
  try {
    const lidos = JSON.parse(readFileSync(arquivo, 'utf8')) as Partial<Dados>
    if (typeof lidos.computador !== 'string' || typeof lidos.jogos !== 'object') throw new Error('formato inesperado')
    return { ...novos, ...lidos }
  } catch (erro) {
    // Sem estes dados, o Kymera só pergunta mais: nenhum save depende deles.
    console.error('Não foi possível ler os dados dos saves:', erro)
    return novos
  }
}

/** Guarda os saves no Drive da pessoa e os traz de volta. Nada é trocado sem uma cópia antes. */
export class Saves implements ApiDosSaves {
  private perfil: Perfil | null = null
  private readonly leitor = new Leitor()
  private locais = new Map<string, Local>()
  private readonly fazendo = new Map<string, 'guardando' | 'restaurando'>()
  private readonly erros = new Map<string, string>()
  private erro: string | null = null
  private ligando = false
  private atualizando = 0
  /** As tarefas acontecem uma por vez, para duas nunca mexerem no mesmo save. */
  private fila: Promise<unknown> = Promise.resolve()
  private readonly esperar: (ms: number) => Promise<void>

  constructor(private readonly opcoes: Opcoes) {
    this.esperar = opcoes.esperar ?? ((ms) => new Promise((pronto) => setTimeout(pronto, ms)))
  }

  /** Passa para a conta aberta. Sem ninguém na conta, nada aparece. */
  async usarConta(): Promise<void> {
    const arquivo = this.opcoes.arquivo()
    // O servidor pode ter dito agora se o Google Drive está disponível.
    if (arquivo === (this.perfil?.arquivo ?? null)) return this.avisar()
    this.locais = new Map()
    this.erros.clear()
    this.erro = null
    if (!arquivo) {
      this.perfil = null
      return this.avisar()
    }
    const perfil: Perfil = { arquivo, dados: lerDados(arquivo), drive: null, copias: [], listadoEm: 0, livre: null }
    this.perfil = perfil
    if (perfil.dados.drive) {
      const renovacao = await this.opcoes.cofre.decifrar(perfil.dados.drive).catch(() => null)
      if (this.perfil !== perfil) return
      if (renovacao) perfil.drive = this.criarDrive(renovacao)
    }
    this.avisar()
  }

  async ver(): Promise<SavesNaTela> {
    return this.naTela()
  }

  async ligar(): Promise<Resultado> {
    const { perfil } = this
    if (!perfil) return { ok: false, erro: 'Entre na sua conta primeiro.' }
    this.ligando = true
    this.avisar()
    try {
      const resposta = await this.opcoes.conta.ligarDrive()
      if (this.perfil !== perfil) return OK
      if (!resposta.ok) return resposta
      // Sem dados, a pessoa cancelou.
      if (!resposta.dados) return OK
      const { acesso, segundos, renovacao } = resposta.dados
      const drive = this.criarDrive(renovacao)
      drive.usar(acesso, segundos)
      const { email, livre } = await drive.conta()
      if (this.perfil !== perfil) return OK
      // As horas de outro Drive não dizem nada sobre as cópias deste.
      if (email !== perfil.dados.email) for (const jogo of Object.values(perfil.dados.jogos)) delete jogo.ate
      Object.assign(perfil, { drive, livre, copias: [], listadoEm: 0 })
      const cifrada = await this.opcoes.cofre.cifrar(renovacao)
      if (this.perfil !== perfil) return OK
      Object.assign(perfil.dados, { drive: cifrada, email })
      this.erro = null
      this.gravar(perfil)
      void this.atualizar()
      return OK
    } catch (erro) {
      return this.explicar(erro)
    } finally {
      this.ligando = false
      this.avisar()
    }
  }

  async cancelar(): Promise<void> {
    this.opcoes.conta.cancelar()
  }

  async desligar(): Promise<void> {
    if (this.perfil) this.esquecerDrive(this.perfil)
    this.erro = null
    this.avisar()
  }

  async mudarAutomatico(ligado: boolean): Promise<void> {
    if (!this.perfil) return
    this.perfil.dados.automatico = ligado === true
    this.gravar(this.perfil)
    this.avisar()
  }

  atualizar(): Promise<Resultado> {
    return this.tarefa(null, null, (perfil) => this.olharTudo(perfil))
  }

  /** Para quem volta ao Kymera: só pergunta ao Drive se a lista já estiver velha. */
  async atualizarSeVelha(): Promise<void> {
    const { perfil } = this
    if (perfil?.drive && Date.now() - perfil.listadoEm > VALIDADE_DA_LISTA_MS && !this.atualizando) await this.atualizar()
  }

  guardar(chave: string): Promise<Resultado> {
    return this.tarefa(chave, 'guardando', async (perfil) => {
      await this.listar(perfil)
      if (!(await this.lerLocal(perfil, chave)).save) throw new ErroDeSave('Nenhum save deste jogo foi encontrado.')
      if (this.situacao(perfil, chave) !== 'em-dia') await this.enviar(perfil, chave, 'manual')
    })
  }

  async guardarTudo(): Promise<Resultado> {
    const primeiro = await this.atualizar()
    if (!primeiro.ok || !this.perfil) return primeiro
    const { perfil } = this
    const chaves = [...this.locais.keys()].filter((c) => ['sem-copia', 'mudou'].includes(this.situacao(perfil, c)))
    let falhas = 0
    for (const chave of chaves) if (!(await this.guardar(chave)).ok) falhas++
    if (falhas === 0) return OK
    return { ok: false, erro: `${falhas} de ${chaves.length} jogos não foram guardados. Veja o motivo em cada um.` }
  }

  restaurar(chave: string, id: string): Promise<Resultado> {
    return this.tarefa(chave, 'restaurando', async (perfil) => {
      await this.listar(perfil)
      const copia = this.copias(perfil, chave).find((c) => c.id === id)
      if (!copia) throw new ErroDeSave('Essa cópia não está mais no Google Drive.')
      const local = await this.lerLocal(perfil, chave)
      if (!this.serve(local.lugares, copia)) {
        throw new ErroDeSave(
          'Este backup guarda os saves em um lugar que não existe aqui. Abra o jogo uma vez ou escolha a pasta do save.'
        )
      }
      if (await this.rodando(chave, local)) throw new ErroDeSave('Feche o jogo antes de restaurar.')
      const drive = this.exigirDrive(perfil)
      const pacote = await desempacotar(await drive.baixar(id), copia.resumo)

      // O save daqui precisa estar na nuvem antes de sair do lugar.
      if (local.save && !this.copias(perfil, chave).some((c) => c.resumo === local.save!.resumo)) {
        await this.enviar(perfil, chave, 'antes', undefined, copia.id)
      }
      if (await this.rodando(chave, local)) throw new ErroDeSave('Feche o jogo antes de restaurar.')
      const { save } = local
      const agora = await this.lerLocal(perfil, chave)
      if (agora.save?.resumo !== save?.resumo) throw new ErroDeSave('O save mudou agora há pouco. Tente de novo.')
      const reserva = join(this.opcoes.reservas, createHash('sha256').update(chave).digest('hex').slice(0, 16))
      await trocar({ atual: agora.save, pacote, lugares: agora.lugares, reserva })

      await this.lerLocal(perfil, chave)
      await this.ficarCom(perfil, chave, copia).catch((erro) => {
        // O save já foi trocado. Sem a anotação, o Kymera só pergunta de novo em outra hora.
        console.error('Restauração:', erro)
      })
    })
  }

  manter(chave: string): Promise<Resultado> {
    return this.tarefa(chave, 'guardando', async (perfil) => {
      await this.listar(perfil)
      const { save } = await this.lerLocal(perfil, chave)
      if (!save) throw new ErroDeSave('Nenhum save deste jogo foi encontrado.')
      const guardada = this.copias(perfil, chave).find((c) => c.resumo === save.resumo)
      if (guardada) await this.ficarCom(perfil, chave, guardada)
      else await this.enviar(perfil, chave, 'manual', maisNova(this.copias(perfil, chave)))
    })
  }

  apagar(id: string): Promise<Resultado> {
    const chave = this.perfil?.copias.find((c) => c.id === id)?.jogo ?? null
    return this.tarefa(chave, null, async (perfil) => {
      await this.exigirDrive(perfil).apagar(id)
      perfil.copias = perfil.copias.filter((c) => c.id !== id)
    })
  }

  async escolherPasta(chave: string): Promise<Resultado> {
    const pasta = await this.opcoes.escolherPasta()
    if (!pasta) return OK
    return this.usarPasta(chave, pasta)
  }

  async usarSugestao(chave: string, pasta: string): Promise<Resultado> {
    // A interface só pode apontar para uma pasta que o Kymera sugeriu.
    if (!this.perfil?.dados.jogos[chave]?.sugestoes?.includes(pasta)) return { ok: false, erro: 'Escolha a pasta de novo.' }
    return this.usarPasta(chave, pasta)
  }

  recusarSugestoes(chave: string): Promise<Resultado> {
    return this.tarefa(chave, null, async (perfil) => {
      const { sugestoes: _, ...resto } = perfil.dados.jogos[chave] ?? {}
      perfil.dados.jogos[chave] = { ...resto, naoAprender: true }
      this.gravar(perfil)
    })
  }

  private async usarPasta(chave: string, pasta: string): Promise<Resultado> {
    if (this.grandeDemais(pasta)) {
      return { ok: false, erro: 'Essa pasta tem muito mais do que o save. Escolha a pasta do save deste jogo.' }
    }
    const { perfil } = this
    const { semSave, sugestoes } = perfil?.dados.jogos[chave] ?? {}
    const esperava = semSave === true || !!sugestoes
    const mudou = await this.mudarPasta(chave, pasta)
    // A pessoa já jogou, e o backup só esperava a pasta.
    if (mudou.ok && esperava && perfil?.drive && perfil.dados.automatico) return this.guardarSozinho(perfil, chave)
    return mudou
  }

  esquecerPasta(chave: string): Promise<Resultado> {
    return this.mudarPasta(chave, null)
  }

  /** Usa o Drive para outra coisa da pessoa, na vez dela. Com ele desligado, não faz nada. */
  async comDrive(fazer: (drive: Drive) => Promise<void>): Promise<Resultado> {
    if (!this.perfil?.drive) return OK
    return this.tarefa(null, null, (perfil) => fazer(this.exigirDrive(perfil)))
  }

  /** Onde os saves dos jogos escolhidos podem estar neste computador. Não precisa do Drive. */
  onde(escolher: (id: string, chave: string) => boolean): { id: string; chave: string; lugares: Lugar[] }[] {
    const { perfil } = this
    if (!perfil) return []
    return [...this.chaves()]
      .filter(([id, chave]) => escolher(id, chave))
      .map(([id, chave]) => ({ id, chave, lugares: this.lugaresDe(perfil, chave)?.lugares ?? [] }))
  }

  /** O jogo fechou: guarda o save, se ele mudou. Com a hora em que abriu, também aprende onde o save fica. */
  async jogoFechou(id: string, desde?: number): Promise<void> {
    const { perfil } = this
    if (!perfil?.drive || !perfil.dados.automatico) return
    const chaves = this.chaves()
    let chave = chaves.get(id)
    if (!chave) {
      // A Steam também abre jogos que a pessoa adicionou à mão, e aí o id não é o da biblioteca.
      const daLista = this.opcoes.catalogo.chaveAtual(id)
      chave = [...chaves.values()].find((c) => c === daLista)
    }
    if (!chave) return
    perfil.dados.jogos[chave] = { ...perfil.dados.jogos[chave], pendente: true }
    this.gravar(perfil)
    await this.esperar(ESPERA_AO_FECHAR_MS)
    let guardado = await this.guardarSozinho(perfil, chave)
    const aprendeu = guardado.ok && desde !== undefined ? await this.aprender(perfil, chave, desde) : null
    if (aprendeu === 'aprendeu') guardado = await this.guardarSozinho(perfil, chave)
    // Com outra conta aberta, o aviso apareceria para outra pessoa.
    if (perfil !== this.perfil) return
    const local = this.locais.get(chave)
    const nome = local?.nome ?? chave
    if (!guardado.ok) return this.opcoes.aoNaoGuardar?.({ chave, nome, erro: guardado.erro })
    if (aprendeu === 'duvida') return this.opcoes.aoNaoGuardar?.({ chave, nome, erro: null, duvida: true })
    // Nos jogos das lojas, a lista é confiável: sem save, quase sempre ele fica com a própria loja.
    if (local?.jogo.origem !== 'manual' || local.save || local.noRegistro) return
    const { semSave, sugestoes } = perfil.dados.jogos[chave] ?? {}
    if (semSave || sugestoes) return
    perfil.dados.jogos[chave] = { ...perfil.dados.jogos[chave], semSave: true }
    this.gravar(perfil)
    this.avisar()
    this.opcoes.aoNaoGuardar?.({ chave, nome, erro: null })
  }

  /** Procura onde o jogo gravou durante a partida, se o save não estava no lugar conhecido. */
  private async aprender(perfil: Perfil, chave: string, desde: number): Promise<'aprendeu' | 'duvida' | null> {
    const local = this.locais.get(chave)
    const dados = perfil.dados.jogos[chave] ?? {}
    if (local?.jogo.origem !== 'manual' || dados.pasta || dados.naoAprender || dados.sugestoes || local.noRegistro) return null
    if (local.save && local.save.mudouEm >= desde) return null
    const achadas = await procurarOndeGravou({ ...ondeAprender(local.jogo, this.opcoes.sistema), desde })
    const servem: typeof achadas = []
    for (const candidata of achadas) {
      // Com um save já conhecido, só vale perguntar por algo que tenha tudo para ser outro.
      if (servem.length === MAXIMO_DE_SUGESTOES || (local.save && candidata.pontos < CLARO)) break
      if (await this.cabe(candidata.pasta)) servem.push(candidata)
    }
    if (servem.length === 0 || perfil !== this.perfil) return null
    const clara = local.save ? null : escolherClara(servem)
    if (clara) return (await this.mudarPasta(chave, clara)).ok ? 'aprendeu' : null
    perfil.dados.jogos[chave] = { ...perfil.dados.jogos[chave], sugestoes: servem.map((c) => c.pasta) }
    this.gravar(perfil)
    this.avisar()
    return 'duvida'
  }

  /** Uma pasta grande demais não é só do save. */
  private async cabe(pasta: string): Promise<boolean> {
    if (this.grandeDemais(pasta)) return false
    const lugar: Lugar = { raiz: RAIZ_ESCOLHIDA, caminho: pasta, partes: [], semCaixa: false }
    return procurar([lugar], null).then(
      (arquivos) => arquivos.length > 0,
      () => false
    )
  }

  /** Ao abrir o Kymera: termina o que ficou pela metade e guarda o que mudou enquanto ele estava fechado. */
  async comecar(): Promise<void> {
    const { perfil } = this
    if (!perfil?.drive || !(await this.atualizar()).ok || !perfil.dados.automatico) return
    for (const chave of [...this.locais.keys()]) {
      const pendente = perfil.dados.jogos[chave]?.pendente
      if (pendente || this.situacao(perfil, chave) === 'mudou') await this.guardarSozinho(perfil, chave)
    }
  }

  naTela(): SavesNaTela {
    const { perfil } = this
    const { temDrive } = this.opcoes.conta
    const drive = perfil?.drive
      ? 'ligado'
      : this.ligando
        ? 'ligando'
        : temDrive === null
          ? 'carregando'
          : temDrive
            ? 'desligado'
            : 'indisponivel'
    return {
      drive,
      email: (perfil?.drive && perfil.dados.email) || null,
      livre: perfil?.livre ?? null,
      automatico: perfil?.dados.automatico ?? true,
      atualizando: this.atualizando > 0,
      erro: this.erro,
      jogos: perfil ? this.jogosNaTela(perfil) : []
    }
  }

  private jogosNaTela(perfil: Perfil): SaveNaTela[] {
    const daNuvem = porJogo(perfil.copias)
    const chaves = new Set([...this.locais.keys(), ...daNuvem.keys()])
    return [...chaves]
      .map((chave) => {
        const local = this.locais.get(chave)
        const copias = daNuvem.get(chave) ?? []
        const { save } = local ?? {}
        return {
          chave,
          nome: local?.nome ?? copias[0]?.nome ?? chave,
          jogo: local?.jogo.id ?? null,
          situacao: this.situacao(perfil, chave),
          local: save
            ? { tamanho: save.tamanho, arquivos: save.arquivos.length, mudouEm: new Date(save.mudouEm).toISOString() }
            : null,
          copias: mostrarCopias(copias, perfil.dados.computador, (c) => !!local && this.serve(local.lugares, c)),
          fazendo: this.fazendo.get(chave) ?? null,
          erro: this.erros.get(chave) ?? local?.erro ?? null,
          noRegistro: local?.noRegistro ?? false,
          pasta: perfil.dados.jogos[chave]?.pasta ?? null,
          faltaPasta: !!local && !save && perfil.dados.jogos[chave]?.semSave === true,
          sugestoes: (local && perfil.dados.jogos[chave]?.sugestoes) || []
        }
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  }

  private async guardarSozinho(perfil: Perfil, chave: string): Promise<Resultado> {
    return this.tarefa(
      chave,
      'guardando',
      async () => {
        for (let tentativa = 1; ; tentativa++) {
          try {
            await this.listar(perfil)
            const { save } = await this.lerLocal(perfil, chave)
            const guardado = !save || this.copias(perfil, chave).some((c) => c.resumo === save.resumo)
            // Com `ate` antigo, uma cópia em conflito não esconde a do outro computador.
            if (!guardado || this.situacao(perfil, chave) === 'mudou') await this.enviar(perfil, chave, 'automatica')
            break
          } catch (erro) {
            if (tentativa === TENTATIVAS || (erro instanceof ErroDoDrive && erro.desligado)) throw erro
            await this.esperar(ESPERA_AO_FECHAR_MS)
          }
        }
        delete perfil.dados.jogos[chave]?.pendente
        this.gravar(perfil)
      },
      perfil
    )
  }

  /** Faz desta cópia a que vale em todos os computadores. As outras continuam no histórico. */
  private async ficarCom(perfil: Perfil, chave: string, copia: Copia): Promise<void> {
    const copias = this.copias(perfil, chave)
    const pontas = atuais(copias)
    const ate = maisNova(copias)
    const drive = this.exigirDrive(perfil)
    if (!pontas.some((c) => c.id === copia.id)) {
      const { id, quando: _, ...resto } = copia
      const { computador } = perfil.dados
      const nova = await drive.repetir(id, {
        ...resto,
        computador,
        nomeDoComputador: this.opcoes.nomeDoComputador,
        tipo: 'manual',
        ate
      })
      perfil.copias.push(nova)
    } else if (pontas.length > 1) {
      await drive.anotar(copia.id, ate)
      copia.ate = ate
    }
    this.lembrarAte(perfil, chave, ate)
  }

  private async enviar(
    perfil: Perfil,
    chave: string,
    tipo: Copia['tipo'],
    ate = perfil.dados.jogos[chave]?.ate ?? '',
    proteger?: string
  ): Promise<void> {
    const drive = this.exigirDrive(perfil)
    const local = this.locais.get(chave)
    if (!local?.save) throw new ErroDeSave('Nenhum save deste jogo foi encontrado.')
    const { save, nome } = local
    const pacote = await empacotar(chave, nome, save)
    const copia = await drive.enviar(
      {
        jogo: chave,
        nome,
        computador: perfil.dados.computador,
        nomeDoComputador: this.opcoes.nomeDoComputador,
        resumo: save.resumo,
        ate,
        tamanho: save.tamanho,
        arquivos: save.arquivos.length,
        tipo,
        raizes: [...new Set(save.arquivos.map((a) => a.chave.slice(0, a.chave.indexOf('/'))))]
      },
      pacote,
      createHash('sha256').update(pacote).digest('hex')
    )
    perfil.copias.push(copia)
    this.lembrarAte(perfil, chave, ate)
    for (const velha of sobrando(this.copias(perfil, chave)).filter((v) => v.id !== proteger)) {
      // O backup já deu certo, então uma falha na limpeza espera a próxima vez.
      const apagada = await drive.apagar(velha.id).then(
        () => true,
        () => false
      )
      if (apagada) perfil.copias = perfil.copias.filter((c) => c.id !== velha.id)
    }
  }

  private lembrarAte(perfil: Perfil, chave: string, ate: string): void {
    if (ate) perfil.dados.jogos[chave] = { ...perfil.dados.jogos[chave], ate }
    this.gravar(perfil)
  }

  private situacao(perfil: Perfil, chave: string) {
    return comparar({
      local: this.locais.get(chave)?.save?.resumo ?? null,
      copias: this.copias(perfil, chave),
      computador: perfil.dados.computador,
      ate: perfil.dados.jogos[chave]?.ate ?? ''
    })
  }

  private copias = (perfil: Perfil, chave: string) => perfil.copias.filter((c) => c.jogo === chave)

  /** O jogo adicionado à mão pode estar aberto pela Steam, com o número dela. */
  private async rodando(chave: string, { jogo }: Local): Promise<boolean> {
    return (await this.opcoes.rodando(jogo.id)) || (chave !== jogo.id && (await this.opcoes.rodando(chave)))
  }

  private serve(lugares: Lugar[], copia: Copia): boolean {
    return copia.raizes.length > 0 && copia.raizes.every((raiz) => lugares.some((l) => l.raiz === raiz))
  }

  private async olharTudo(perfil: Perfil): Promise<void> {
    this.atualizando++
    this.avisar()
    try {
      const chaves = new Set(this.chaves().values())
      for (const chave of this.locais.keys()) if (!chaves.has(chave)) this.locais.delete(chave)
      for (const chave of chaves) await this.lerLocal(perfil, chave)
      if (!perfil.drive) return
      await this.listar(perfil)
      const { livre } = await perfil.drive.conta()
      perfil.livre = livre
    } finally {
      this.atualizando--
    }
  }

  private async listar(perfil: Perfil): Promise<void> {
    const { catalogo } = this.opcoes
    const recebidas = await this.exigirDrive(perfil).listar()
    perfil.copias = recebidas.map((c) => ({ ...c, jogo: catalogo.chaveAtual(c.jogo) }))
    perfil.listadoEm = Date.now()
  }

  /** Chave de cada jogo instalado, pelo id da biblioteca. */
  private chaves(): Map<string, string> {
    const { catalogo, jogos } = this.opcoes
    return new Map(jogos().map((j) => [j.id, chaveDoJogo(j, catalogo.buscar(j))]))
  }

  /** Onde procurar o save, ou `null` sem o jogo aqui. Dois jogos iguais, de lojas diferentes, dividem o save. */
  private lugaresDe(perfil: Perfil, chave: string): Pick<Local, 'jogo' | 'lugares' | 'noRegistro'> | null {
    const { catalogo, sistema, jogos, raizDaSteam } = this.opcoes
    const iguais = jogos().filter((j) => chaveDoJogo(j, catalogo.buscar(j)) === chave)
    const [jogo] = iguais
    if (!jogo) return null
    const { pasta } = perfil.dados.jogos[chave] ?? {}
    const dados = catalogo.buscar(jogo) ?? catalogo.buscarParecido(jogo)
    const lugares: Lugar[] = []
    if (pasta) {
      const semCaixa = sistema.plataforma === 'win32' || pasta.includes('/drive_c/')
      lugares.push({ raiz: RAIZ_ESCOLHIDA, caminho: pasta, partes: [], semCaixa })
    } else {
      for (const igual of iguais) {
        for (const lugar of lugaresDoJogo(igual, dados, sistema, raizDaSteam())) {
          // Cada raiz leva a uma pasta só, senão a restauração não saberia onde gravar.
          if (lugares.every((l) => l.raiz !== lugar.raiz || l.caminho === lugar.caminho)) lugares.push(lugar)
        }
      }
    }
    return { jogo, lugares, noRegistro: dados?.registro === true && !pasta }
  }

  /** Lê de novo o save de um jogo deste computador. */
  private async lerLocal(perfil: Perfil, chave: string): Promise<Local> {
    const achado = this.lugaresDe(perfil, chave)
    if (!achado) {
      this.locais.delete(chave)
      throw new ErroDeSave('Este jogo não está neste computador. Instale e abra uma vez para restaurar o save.')
    }
    const local: Local = { ...achado, nome: achado.jogo.nome, save: null, erro: null }
    try {
      local.save = await this.leitor.ler(local.lugares, this.opcoes.steamId())
    } catch (erro) {
      const { erro: texto } = this.explicar(erro)
      local.erro = texto
      // Quem só mostra a lista segue em frente, e quem ia mexer no save para aqui.
      this.locais.set(chave, local)
      if (this.fazendo.has(chave)) throw new ErroDeSave(texto)
    }
    this.locais.set(chave, local)
    return local
  }

  private mudarPasta(chave: string, pasta: string | null): Promise<Resultado> {
    return this.tarefa(chave, null, async (perfil) => {
      const { pasta: _, sugestoes: _s, ...resto } = perfil.dados.jogos[chave] ?? {}
      // Quem volta à pasta de sempre não quer que o Kymera mude de novo.
      perfil.dados.jogos[chave] = pasta ? { ...resto, pasta } : { ...resto, naoAprender: true }
      this.gravar(perfil)
      await this.lerLocal(perfil, chave)
    })
  }

  /** Pastas que têm muito mais do que o save de um jogo. */
  private grandeDemais(pasta: string): boolean {
    const { casa, documentos, ambiente } = this.opcoes.sistema
    const comuns = [casa, documentos, ambiente.APPDATA, ambiente.LOCALAPPDATA, join(casa, '.config'), join(casa, '.local/share')]
    const alvo = resolve(pasta)
    return alvo === dirname(alvo) || (resolve(casa) + sep).startsWith(alvo + sep) || comuns.some((c) => !!c && resolve(c) === alvo)
  }

  /** Espera a vez na fila, mostra o que está acontecendo e transforma a falha em um aviso. */
  private async tarefa(
    chave: string | null,
    como: 'guardando' | 'restaurando' | null,
    fazer: (perfil: Perfil) => Promise<void>,
    perfil = this.perfil
  ): Promise<Resultado> {
    if (!perfil) return { ok: false, erro: 'Entre na sua conta primeiro.' }
    const vez = this.fila.then(async (): Promise<Resultado> => {
      // Quem entrou depois pode ter outros jogos. O que ficou pendente espera a conta voltar.
      if (perfil !== this.perfil) return { ok: false, erro: 'A conta mudou.' }
      if (chave) this.erros.delete(chave)
      if (chave && como) this.fazendo.set(chave, como)
      this.avisar()
      try {
        await fazer(perfil)
        if (!chave) this.erro = null
        return OK
      } catch (erro) {
        const falha = this.explicar(erro)
        if (erro instanceof ErroDoDrive && erro.desligado) {
          this.esquecerDrive(perfil)
          this.erro = falha.erro
        } else if (chave && como) this.erros.set(chave, falha.erro)
        else if (!chave) this.erro = falha.erro
        return falha
      } finally {
        if (chave) this.fazendo.delete(chave)
        this.avisar()
      }
    })
    this.fila = vez
    return vez
  }

  private explicar(erro: unknown): { ok: false; erro: string } {
    if (erro instanceof ErroDeSave || erro instanceof ErroDoDrive) return { ok: false, erro: erro.message }
    console.error('Saves:', erro)
    const codigo = (erro as NodeJS.ErrnoException)?.code ?? ''
    return { ok: false, erro: MENSAGENS[codigo] ?? 'Algo deu errado com o save. Tente de novo.' }
  }

  private criarDrive(renovacao: string): Drive {
    const { enderecoDoDrive, buscar, conta } = this.opcoes
    return new Drive(
      {
        endereco: enderecoDoDrive,
        buscar,
        renovar: (valor) => conta.pedirComSessao('POST', '/drive/renovar', { renovacao: valor })
      },
      renovacao
    )
  }

  private exigirDrive(perfil: Perfil): Drive {
    if (!perfil.drive) throw new ErroDeSave('Ligue o Google Drive primeiro.')
    return perfil.drive
  }

  private esquecerDrive(perfil: Perfil): void {
    Object.assign(perfil, { drive: null, copias: [], listadoEm: 0, livre: null })
    perfil.dados.drive = null
    this.gravar(perfil)
  }

  private gravar({ arquivo, dados }: Perfil): void {
    try {
      mkdirSync(dirname(arquivo), { recursive: true })
      const temporario = `${arquivo}.tmp`
      writeFileSync(temporario, JSON.stringify(dados, null, 2), { mode: 0o600 })
      renameSync(temporario, arquivo)
    } catch (erro) {
      console.error('Não foi possível guardar os dados dos saves:', erro)
    }
  }

  private avisar(): void {
    this.opcoes.aoMudar(this.naTela())
  }
}
