import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SavesNaTela } from '../src/compartilhado/api'
import { desempacotar, empacotar, Leitor, trocar } from '../src/main/saves/arquivos'
import { Catalogo, type JogoInstalado, type Lugar } from '../src/main/saves/lugares'
import { Saves, type SaveNaoGuardado } from '../src/main/saves/saves'
import { criarZip, lerZip } from '../src/main/saves/zip'
import { criarDrive } from './drive-de-mentira.mjs'

const catalogo = new Catalogo(join(import.meta.dirname, '../dados/lugares-dos-saves.json'))
const CHAVE = 'steam:413150'
const inverter = async (texto: string) => [...texto].reverse().join('')

let pasta: string
let drive: Awaited<ReturnType<typeof criarDrive>>
beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), 'saves-'))
  drive = await criarDrive()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  drive.fechar()
  rmSync(pasta, { recursive: true, force: true })
})

const escrever = (arquivo: string, texto: string) => {
  mkdirSync(dirname(arquivo), { recursive: true })
  writeFileSync(arquivo, texto)
}

/** Um computador com o Stardew Valley: Windows ou Linux com o Proton. */
function criarComputador(nome: string, plataforma: 'win32' | 'linux' = 'win32') {
  const casa = join(pasta, nome)
  const prefixo = join(casa, 'compatdata/413150')
  const roaming =
    plataforma === 'win32'
      ? join(casa, 'AppData/Roaming')
      : join(prefixo, 'pfx/drive_c/users/steamuser/AppData/Roaming')
  mkdirSync(roaming, { recursive: true })
  const daqui = join(roaming, 'StardewValley/Saves')
  const estado = {
    conta: 'ana' as string | null,
    rodando: false,
    renovacaoVale: true,
    jogos: [
      { id: CHAVE, origem: 'steam', nome: 'Stardew Valley', pasta: null, prefixo: plataforma === 'linux' ? prefixo : null }
    ] as JogoInstalado[],
    escolhida: null as string | null,
    tela: null as SavesNaTela | null,
    avisos: [] as SaveNaoGuardado[]
  }
  const criar = () =>
    new Saves({
      arquivo: () => estado.conta && join(casa, `saves-${estado.conta}.json`),
      cofre: { cifrar: inverter, decifrar: inverter },
      catalogo,
      sistema: { plataforma, casa, usuario: 'ana', documentos: join(casa, 'Documentos'), ambiente: {} },
      nomeDoComputador: nome,
      reservas: join(casa, 'reservas'),
      jogos: () => estado.jogos,
      raizDaSteam: () => null,
      steamId: () => null,
      rodando: async () => estado.rodando,
      conta: {
        temDrive: true,
        ligarDrive: async () => ({
          ok: true,
          dados: { acesso: 'acesso-certo', segundos: 3600, renovacao: 'renovacao-certa' }
        }),
        cancelar: () => {},
        pedirComSessao: async () =>
          (estado.renovacaoVale
            ? { ok: true, dados: { acesso: 'acesso-certo', segundos: 3600 } }
            : { ok: false, status: 409, erro: 'Ligue o Google Drive de novo.' }) as never
      },
      enderecoDoDrive: drive.endereco,
      buscar: fetch,
      escolherPasta: async () => estado.escolhida,
      aoMudar: (tela) => (estado.tela = tela),
      aoNaoGuardar: (aviso) => void estado.avisos.push(aviso),
      esperar: async () => {}
    })
  const saves = criar()
  const jogo = () => saves.naTela().jogos.find((j) => j.chave === CHAVE)
  return {
    casa,
    estado,
    saves,
    criar,
    jogo,
    gravar: (arquivo: string, texto: string) => escrever(join(daqui, arquivo), texto),
    ler: (arquivo: string) => readFileSync(join(daqui, arquivo), 'utf8'),
    tem: (arquivo: string) => existsSync(join(daqui, arquivo)),
    pastaDoSave: daqui,
    ligar: async () => {
      await saves.usarConta()
      expect(await saves.ligar()).toEqual({ ok: true })
      expect(await saves.atualizar()).toEqual({ ok: true })
    }
  }
}

describe('backup', () => {
  it('guarda sozinho quando o jogo fecha, e só se o save mudou', async () => {
    const pc = criarComputador('pc')
    pc.gravar('Ana/SaveGameInfo', 'dia 1')
    await pc.ligar()
    expect(pc.jogo()).toMatchObject({ situacao: 'sem-copia', nome: 'Stardew Valley', local: { arquivos: 1 } })
    await pc.saves.jogoFechou(CHAVE)
    expect(pc.jogo()).toMatchObject({ situacao: 'em-dia', copias: [{ tipo: 'automatica', atual: true, serve: true }] })
    await pc.saves.jogoFechou(CHAVE)
    expect(drive.copias()).toHaveLength(1)

    pc.gravar('Ana/SaveGameInfo', 'dia 20')
    await pc.saves.jogoFechou(CHAVE)
    // A cópia antiga continua lá.
    expect(drive.copias()).toHaveLength(2)
    expect(drive.copias()[0]!.name).toMatch(/^Stardew Valley - 20.* - pc\.zip$/)
  })

  it('termina na próxima abertura o backup que a internet impediu', async () => {
    const pc = criarComputador('pc')
    pc.gravar('Ana/SaveGameInfo', 'dia 1')
    await pc.ligar()
    drive.falhas.push(...Array.from({ length: 3 }, () => ({ em: '/upload/', status: 500 })))
    await pc.saves.jogoFechou(CHAVE)
    expect(pc.jogo()).toMatchObject({ situacao: 'sem-copia', erro: expect.stringContaining('Google Drive') })

    const outra = pc.criar()
    await outra.usarConta()
    await outra.comecar()
    expect(drive.copias()).toHaveLength(1)
  })

  it('não guarda sozinho com a opção desligada', async () => {
    const pc = criarComputador('pc')
    pc.gravar('Ana/SaveGameInfo', 'dia 1')
    await pc.ligar()
    await pc.saves.mudarAutomatico(false)
    await pc.saves.jogoFechou(CHAVE)
    expect(drive.copias()).toHaveLength(0)
    expect(await pc.saves.guardarTudo()).toEqual({ ok: true })
    expect(drive.copias()).toHaveLength(1)
  })

  it('avisa quando o Drive está cheio e quando a permissão venceu', async () => {
    const pc = criarComputador('pc')
    pc.gravar('Ana/SaveGameInfo', 'dia 1')
    await pc.ligar()
    drive.falhas.push({ em: '/envio/', status: 403, motivo: 'storageQuotaExceeded' })
    expect(await pc.saves.guardar(CHAVE)).toMatchObject({ ok: false, erro: expect.stringContaining('cheio') })
    expect(drive.copias()).toHaveLength(0)

    pc.estado.renovacaoVale = false
    const outra = pc.criar()
    await outra.usarConta()
    expect(outra.naTela().drive).toBe('ligado')
    expect((await outra.atualizar()).ok).toBe(false)
    expect(outra.naTela()).toMatchObject({ drive: 'desligado', erro: 'Ligue o Google Drive de novo.' })
  })

  it('separa as contas e não deixa a permissão legível no disco', async () => {
    const pc = criarComputador('pc')
    pc.gravar('Ana/SaveGameInfo', 'dia 1')
    await pc.ligar()
    expect(readFileSync(join(pc.casa, 'saves-ana.json'), 'utf8')).not.toContain('renovacao-certa')
    pc.estado.conta = 'bia'
    await pc.saves.usarConta()
    expect(pc.saves.naTela()).toMatchObject({ drive: 'desligado', email: null, jogos: [] })
    pc.estado.conta = null
    await pc.saves.usarConta()
    expect((await pc.saves.guardar(CHAVE)).ok).toBe(false)
  })
})

describe('restauração', () => {
  it('leva o save do Windows para o Linux com o Proton, e de volta', async () => {
    const janela = criarComputador('janela')
    const linux = criarComputador('linux', 'linux')
    janela.gravar('Ana/SaveGameInfo', 'dia 1')
    await janela.ligar()
    await janela.saves.jogoFechou(CHAVE)

    await linux.ligar()
    expect(linux.jogo()).toMatchObject({ situacao: 'na-nuvem', local: null })
    expect(await linux.saves.restaurar(CHAVE, linux.jogo()!.copias[0]!.id)).toEqual({ ok: true })
    expect(linux.ler('Ana/SaveGameInfo')).toBe('dia 1')
    expect(linux.jogo()?.situacao).toBe('em-dia')

    linux.gravar('Ana/SaveGameInfo', 'dia 30')
    linux.gravar('Ana/novo', 'x')
    await linux.saves.jogoFechou(CHAVE)
    await janela.saves.atualizar()
    expect(janela.jogo()?.situacao).toBe('nova')
    expect(await janela.saves.restaurar(CHAVE, janela.jogo()!.copias[0]!.id)).toEqual({ ok: true })
    expect(janela.ler('Ana/SaveGameInfo')).toBe('dia 30')
    expect(janela.ler('Ana/novo')).toBe('x')
    expect(janela.jogo()?.situacao).toBe('em-dia')
    // O save daqui já estava na nuvem, então nada precisou ser guardado antes.
    expect(drive.copias()).toHaveLength(2)
  })

  it('guarda na nuvem o save daqui antes de trocar, se ele ainda não estiver lá', async () => {
    const a = criarComputador('a')
    const b = criarComputador('b')
    a.gravar('Ana/SaveGameInfo', 'da A')
    b.gravar('Ana/SaveGameInfo', 'da B')
    b.gravar('Bia/SaveGameInfo', 'só na B')
    await a.ligar()
    await a.saves.jogoFechou(CHAVE)
    await b.ligar()
    expect(b.jogo()?.situacao).toBe('escolher')
    const [daA] = b.jogo()!.copias
    expect(await b.saves.restaurar(CHAVE, daA!.id)).toEqual({ ok: true })
    expect(b.ler('Ana/SaveGameInfo')).toBe('da A')
    expect(b.tem('Bia/SaveGameInfo')).toBe(false)
    expect(b.jogo()?.situacao).toBe('em-dia')
    const antes = b.jogo()!.copias.find((c) => c.tipo === 'antes')
    expect(antes).toBeDefined()
    // Arrependeu-se: a cópia feita antes volta inteira.
    expect(await b.saves.restaurar(CHAVE, antes!.id)).toEqual({ ok: true })
    expect(b.ler('Bia/SaveGameInfo')).toBe('só na B')
    // E o outro computador fica sabendo qual save vale.
    await a.saves.atualizar()
    expect(a.jogo()?.situacao).toBe('nova')
  })

  it('não troca nada se a cópia do save daqui não puder ir para a nuvem', async () => {
    const a = criarComputador('a')
    const b = criarComputador('b')
    a.gravar('Ana/SaveGameInfo', 'da A')
    b.gravar('Ana/SaveGameInfo', 'da B')
    await a.ligar()
    await a.saves.jogoFechou(CHAVE)
    await b.ligar()
    drive.falhas.push({ em: '/upload/', status: 500 })
    expect((await b.saves.restaurar(CHAVE, b.jogo()!.copias[0]!.id)).ok).toBe(false)
    expect(b.ler('Ana/SaveGameInfo')).toBe('da B')
  })

  it('espera a escolha da pessoa, e manter o save daqui resolve para os dois lados', async () => {
    const a = criarComputador('a')
    const b = criarComputador('b')
    a.gravar('Ana/SaveGameInfo', 'da A')
    b.gravar('Ana/SaveGameInfo', 'da B')
    await a.ligar()
    await a.saves.jogoFechou(CHAVE)
    await b.ligar()
    // Jogar em conflito guarda a cópia, mas não decide sozinho.
    await b.saves.jogoFechou(CHAVE)
    expect(b.jogo()).toMatchObject({ situacao: 'escolher', copias: [{ atual: true }, { atual: true }] })
    expect(await b.saves.manter(CHAVE)).toEqual({ ok: true })
    expect(b.jogo()?.situacao).toBe('em-dia')
    expect(b.ler('Ana/SaveGameInfo')).toBe('da B')
    await a.saves.atualizar()
    expect(a.jogo()?.situacao).toBe('nova')
    expect(a.ler('Ana/SaveGameInfo')).toBe('da A')
  })

  it('recusa com o jogo aberto, com uma cópia estragada e com o jogo fora do computador', async () => {
    const pc = criarComputador('pc')
    pc.gravar('Ana/SaveGameInfo', 'dia 1')
    await pc.ligar()
    await pc.saves.jogoFechou(CHAVE)
    const [copia] = pc.jogo()!.copias
    pc.gravar('Ana/SaveGameInfo', 'dia 2')
    pc.estado.rodando = true
    expect(await pc.saves.restaurar(CHAVE, copia!.id)).toMatchObject({ ok: false, erro: expect.stringContaining('Feche') })
    pc.estado.rodando = false
    const noDrive = drive.arquivos.get(copia!.id)!
    noDrive.conteudo = Buffer.concat([noDrive.conteudo.subarray(0, 60), Buffer.from('xx'), noDrive.conteudo.subarray(62)])
    expect(await pc.saves.restaurar(CHAVE, copia!.id)).toMatchObject({ ok: false, erro: expect.stringContaining('estragado') })
    expect(pc.ler('Ana/SaveGameInfo')).toBe('dia 2')
    pc.estado.jogos = []
    expect((await pc.saves.restaurar(CHAVE, copia!.id)).ok).toBe(false)
  })
})

it('usa a pasta que a pessoa escolheu, menos as que têm o computador inteiro', async () => {
  const pc = criarComputador('pc')
  await pc.ligar()
  expect(pc.jogo()?.situacao).toBe('sem-save')
  pc.estado.escolhida = pc.casa
  expect((await pc.saves.escolherPasta(CHAVE)).ok).toBe(false)
  pc.estado.escolhida = join(pc.casa, 'meus saves')
  escrever(join(pc.estado.escolhida, 'um.sav'), '1')
  expect(await pc.saves.escolherPasta(CHAVE)).toEqual({ ok: true })
  expect(pc.jogo()).toMatchObject({ situacao: 'sem-copia', pasta: pc.estado.escolhida, local: { arquivos: 1 } })
  await pc.saves.esquecerPasta(CHAVE)
  expect(pc.jogo()).toMatchObject({ situacao: 'sem-save', pasta: null })
})

describe('jogo adicionado à mão', () => {
  const adicionar = (pc: ReturnType<typeof criarComputador>, nome: string) => {
    const prefixo = join(pc.casa, 'Games/umu/umu-default')
    const pasta = join('/home/ana/Jogos', nome)
    pc.estado.jogos.push({ id: nome, origem: 'manual', nome, pasta, executavel: join(pasta, 'jogo.exe'), prefixo })
    return join(prefixo, 'drive_c/users/steamuser')
  }
  const ver = (pc: ReturnType<typeof criarComputador>, nome: string) => pc.saves.naTela().jogos.find((j) => j.nome === nome)

  it('guarda o save de outra edição quando o jogo fecha', async () => {
    const pc = criarComputador('pc', 'linux')
    const usuario = adicionar(pc, 'Sea of Stars: Sunset Edition')
    escrever(join(usuario, 'AppData/LocalLow/Sabotage Studio/Sea of Stars/um.sav'), '1')
    await pc.ligar()
    await pc.saves.jogoFechou('Sea of Stars: Sunset Edition')
    expect(ver(pc, 'Sea of Stars: Sunset Edition')).toMatchObject({ situacao: 'em-dia', local: { arquivos: 1 } })
    expect(drive.copias()).toHaveLength(1)
    expect(pc.estado.avisos).toEqual([])
  })

  it('guarda quando o jogo adicionado à mão foi aberto pela Steam', async () => {
    const pc = criarComputador('pc', 'linux')
    const usuario = adicionar(pc, 'Sea of Stars')
    escrever(join(usuario, 'AppData/LocalLow/Sabotage Studio/Sea of Stars/um.sav'), '1')
    pc.estado.jogos = pc.estado.jogos.filter((j) => j.origem === 'manual')
    await pc.ligar()
    const { chave } = ver(pc, 'Sea of Stars')!
    expect(chave).toMatch(/^steam:/)
    await pc.saves.jogoFechou(chave)
    expect(ver(pc, 'Sea of Stars')).toMatchObject({ situacao: 'em-dia' })
    expect(drive.copias()).toHaveLength(1)
    // Um jogo da Steam que não está na biblioteca não mexe em nada.
    await pc.saves.jogoFechou('steam:570')
    expect(drive.copias()).toHaveLength(1)
  })

  it('aprende a pasta do save pelo que o jogo gravou, e não muda depois que a pessoa volta atrás', async () => {
    const pc = criarComputador('pc', 'linux')
    const usuario = adicionar(pc, 'Um jogo meu')
    await pc.ligar()
    const desde = Date.now()
    escrever(join(usuario, 'AppData/Local/Um jogo meu/Saves/um.dat'), '1')
    await pc.saves.jogoFechou('Um jogo meu', desde)
    const pasta = join(usuario, 'AppData/Local/Um jogo meu/Saves')
    expect(ver(pc, 'Um jogo meu')).toMatchObject({ situacao: 'em-dia', pasta, sugestoes: [] })
    expect(drive.copias()).toHaveLength(1)
    // A leitura das conquistas também passa a olhar a pasta aprendida.
    expect(pc.saves.onde((id) => id === 'Um jogo meu')).toMatchObject([{ lugares: [{ caminho: pasta }] }])
    expect(pc.estado.avisos).toEqual([])

    await pc.saves.esquecerPasta(ver(pc, 'Um jogo meu')!.chave)
    await pc.saves.jogoFechou('Um jogo meu', desde)
    expect(ver(pc, 'Um jogo meu')).toMatchObject({ pasta: null, sugestoes: [] })
  })

  it('pergunta uma vez se houver dúvida, e só aceita uma das pastas sugeridas', async () => {
    const pc = criarComputador('pc', 'linux')
    const usuario = adicionar(pc, 'Um jogo meu')
    await pc.ligar()
    const desde = Date.now()
    escrever(join(usuario, 'AppData/Local/Um jogo meu/Saves/um.dat'), '1')
    escrever(join(usuario, 'Documents/Um jogo meu/save.dat'), '2')
    await pc.saves.jogoFechou('Um jogo meu', desde)
    await pc.saves.jogoFechou('Um jogo meu', desde)
    expect(pc.estado.avisos).toMatchObject([{ duvida: true }])
    const { chave, sugestoes } = ver(pc, 'Um jogo meu')!
    expect(sugestoes).toHaveLength(2)
    expect((await pc.saves.usarSugestao(chave, pc.casa)).ok).toBe(false)
    expect(await pc.saves.usarSugestao(chave, sugestoes![0]!)).toEqual({ ok: true })
    expect(ver(pc, 'Um jogo meu')).toMatchObject({ situacao: 'em-dia', pasta: sugestoes![0], sugestoes: [] })
    expect(drive.copias()).toHaveLength(1)
  })

  it('avisa uma vez que falta a pasta, e guarda assim que ela é escolhida', async () => {
    const pc = criarComputador('pc', 'linux')
    adicionar(pc, 'Um jogo meu')
    adicionar(pc, 'Outro jogo meu')
    await pc.ligar()
    expect(ver(pc, 'Um jogo meu')?.faltaPasta).toBe(false)
    await pc.saves.jogoFechou('Um jogo meu')
    await pc.saves.jogoFechou('Um jogo meu')
    expect(pc.estado.avisos).toEqual([{ chave: 'nome:umjogomeu', nome: 'Um jogo meu', erro: null }])
    expect(ver(pc, 'Um jogo meu')).toMatchObject({ situacao: 'sem-save', faltaPasta: true })
    expect(ver(pc, 'Outro jogo meu')?.faltaPasta).toBe(false)

    pc.estado.escolhida = join(pc.casa, 'saves do jogo')
    escrever(join(pc.estado.escolhida, 'um.sav'), '1')
    expect(await pc.saves.escolherPasta('nome:umjogomeu')).toEqual({ ok: true })
    expect(ver(pc, 'Um jogo meu')).toMatchObject({ situacao: 'em-dia', faltaPasta: false })
    expect(ver(pc, 'Outro jogo meu')).toMatchObject({ situacao: 'sem-save', pasta: null })

    escrever(join(pc.estado.escolhida, 'um.sav'), '2')
    await pc.saves.jogoFechou('Um jogo meu')
    expect(drive.copias()).toHaveLength(2)
  })

  it('não avisa nos jogos das lojas sem save, e avisa se o envio falhar', async () => {
    const pc = criarComputador('pc')
    await pc.ligar()
    await pc.saves.jogoFechou(CHAVE)
    expect(pc.estado.avisos).toEqual([])
    pc.gravar('Ana/SaveGameInfo', 'dia 1')
    for (let i = 0; i < 3; i++) drive.falhas.push({ em: '/envio/', status: 403, motivo: 'storageQuotaExceeded' })
    await pc.saves.jogoFechou(CHAVE)
    expect(pc.estado.avisos).toMatchObject([{ nome: 'Stardew Valley', erro: expect.any(String) }])
  })
})

it('mostra as cópias de jogos que não estão no computador e apaga uma', async () => {
  const pc = criarComputador('pc')
  pc.gravar('Ana/SaveGameInfo', 'dia 1')
  await pc.ligar()
  await pc.saves.guardar(CHAVE)
  pc.estado.jogos = []
  await pc.saves.atualizar()
  expect(pc.jogo()).toMatchObject({ jogo: null, nome: 'Stardew Valley', situacao: 'na-nuvem', copias: [{ serve: false }] })
  expect(await pc.saves.apagar(pc.jogo()!.copias[0]!.id)).toEqual({ ok: true })
  expect(pc.jogo()).toBeUndefined()
  // Só foi para a lixeira.
  expect([...drive.arquivos.values()].filter((a) => a.trashed)).toHaveLength(1)
})

describe('arquivos', () => {
  const lugar = (partes: string[], semCaixa = true): Lugar[] => [{ raiz: 'winAppData', caminho: join(pasta, 'r'), partes, semCaixa }]
  const conteudo = (relativo: string) => readFileSync(join(pasta, 'r', relativo), 'utf8')

  it('acha as pastas da conta da Steam, com outras maiúsculas, sem seguir atalhos', async () => {
    const conta = '76561197972611406'
    escrever(join(pasta, `r/jogo/${conta}/a.sav`), '1')
    escrever(join(pasta, 'r/jogo/76561197960265729/a.sav'), 'de outra pessoa')
    escrever(join(pasta, 'fora/segredo'), 'x')
    if (process.platform !== 'win32') symlinkSync(join(pasta, 'fora'), join(pasta, `r/jogo/${conta}/atalho`))
    const save = await new Leitor().ler(lugar(['Jogo', '<storeUserId>']), conta)
    // O Windows aceita o nome da lista, então não importa qual dos dois aparece aqui.
    expect(save?.arquivos.map((a) => a.chave.toLowerCase())).toEqual([`winappdata/jogo/${conta}/a.sav`])
  })

  it('mantém as datas, tira o que não está no backup e não mexe em arquivos vizinhos', async () => {
    const lugares = lugar(['Jogo', '*.sav'])
    escrever(join(pasta, 'r/Jogo/1.sav'), 'antigo')
    escrever(join(pasta, 'r/Jogo/opcoes.ini'), 'fica')
    utimesSync(join(pasta, 'r/Jogo/1.sav'), 1_700_000_000, 1_700_000_000)
    const leitor = new Leitor()
    const antigo = (await leitor.ler(lugares, null))!
    const bytes = await empacotar('steam:1', 'Jogo', antigo)
    escrever(join(pasta, 'r/Jogo/1.sav'), 'novo')
    escrever(join(pasta, 'r/Jogo/2.sav'), 'novo')
    const atual = await leitor.ler(lugares, null)
    const pacote = await desempacotar(bytes, antigo.resumo)
    await trocar({ atual, pacote, lugares, reserva: join(pasta, 'reserva') })
    expect(readdirSync(join(pasta, 'r/Jogo')).sort()).toEqual(['1.sav', 'opcoes.ini'])
    expect(conteudo('Jogo/1.sav')).toBe('antigo')
    expect(Math.round(statSync(join(pasta, 'r/Jogo/1.sav')).mtimeMs / 1000)).toBe(1_700_000_000)
    expect(JSON.parse(readFileSync(join(pasta, 'reserva/lista.json'), 'utf8'))).toHaveLength(2)
    expect((await leitor.ler(lugares, null))?.resumo).toBe(antigo.resumo)
  })

  it('recusa um backup que tenta gravar fora da pasta do save', async () => {
    const troca = (chave: string) =>
      trocar({
        atual: null,
        pacote: { arquivos: [{ chave, dados: Buffer.from('x'), mudouEm: 1 }] },
        lugares: lugar(['Jogo', '*.sav']),
        reserva: join(pasta, 'reserva')
      })
    for (const chave of [
      'winAppData/Jogo/../../fora.sav',
      'winAppData/Outro/1.sav',
      'winAppData/Jogo/1.exe',
      'home/Jogo/1.sav',
      'winAppData/Jogo\\..\\1.sav',
      'winAppData'
    ]) {
      await expect(troca(chave), chave).rejects.toThrow('Nada foi trocado')
    }
    expect(existsSync(join(pasta, 'r'))).toBe(false)
  })

  it('devolve o save anterior se a troca falhar no meio', async () => {
    const lugares = lugar(['*', '1.sav'])
    escrever(join(pasta, 'r/A/1.sav'), 'atual')
    const atual = await new Leitor().ler(lugares, null)
    const novo = (chave: string) => ({ chave, dados: Buffer.from('novo'), mudouEm: 1 })
    // O arquivo repetido some na primeira troca, então a segunda falha.
    const arquivos = ['winAppData/A/1.sav', 'winAppData/B/1.sav', 'winAppData/B/1.sav'].map(novo)
    const reserva = join(pasta, 'reserva')
    await expect(trocar({ atual, pacote: { arquivos }, lugares, reserva })).rejects.toThrow('anterior continua')
    expect(conteudo('A/1.sav')).toBe('atual')
    expect(readdirSync(join(pasta, 'r/B'))).toEqual([])
  })
})

it('o zip guarda nomes com acento e recusa conteúdo trocado', async () => {
  const zip = await criarZip([
    { nome: 'saves/Ação.sav', dados: Buffer.from('a'.repeat(5000)) },
    { nome: 'vazio', dados: Buffer.alloc(0) }
  ])
  const lido = await lerZip(zip, 10_000)
  expect(lido.get('saves/Ação.sav')?.length).toBe(5000)
  expect(lido.get('vazio')?.length).toBe(0)
  await expect(lerZip(zip, 100)).rejects.toThrow()
  await expect(lerZip(zip.subarray(0, 40), 10_000)).rejects.toThrow()
})
