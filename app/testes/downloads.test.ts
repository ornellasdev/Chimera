import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import createTorrent from 'create-torrent'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DownloadNaTela } from '../src/compartilhado/api'
import { Downloads } from '../src/main/downloads/downloads'
import { MotorDeTorrents } from '../src/main/downloads/motor'

let pasta: string
let baixados: string
let torrent: string
let motores: MotorDeTorrents[]

const lixo: string[] = []
const motorDeTeste = (opcoes: Partial<ConstructorParameters<typeof MotorDeTorrents>[0]> = {}) => {
  const motor = new MotorDeTorrents({ semRedeAberta: true, aoAvisar: () => {}, ...opcoes })
  motores.push(motor)
  return motor
}

/** Uma lista de downloads com um motor de verdade. */
function criar() {
  let motor!: MotorDeTorrents
  let lista: DownloadNaTela[] = []
  const aoTerminar = vi.fn()
  const downloads = new Downloads({
    copias: join(pasta, 'copias'),
    pastaPadrao: baixados,
    criarMotor: (aoAvisar) => (motor = motorDeTeste({ aoAvisar })),
    escolherTorrent: async () => torrent,
    escolherPasta: async () => baixados,
    mostrarNaPasta: () => {},
    jogarNoLixo: async (caminho) => {
      lixo.push(caminho)
      rmSync(caminho, { recursive: true })
    },
    procurarJogo: async (caminho) => ({ pasta: caminho, achados: [] }),
    aoMudar: (nova) => (lista = nova),
    aoTerminar
  })
  return { downloads, aoTerminar, motor: () => motor, estado: () => lista.map((d) => d.estado) }
}

/** Alguém que já tem os arquivos e os envia. Devolve o endereço dele. */
async function semear(id: string): Promise<string> {
  const motor = motorDeTeste()
  await motor.comecar({ id, dados: new Uint8Array(readFileSync(torrent)), pasta: join(pasta, 'origem'), compartilhar: true, soEnviar: true })
  const { cliente } = motor as unknown as { cliente: { address(): { port: number } | null } }
  await vi.waitUntil(() => cliente.address())
  return `127.0.0.1:${cliente.address()!.port}`
}

beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), 'kymera-downloads-'))
  baixados = join(pasta, 'baixados')
  motores = []
  lixo.length = 0
  const jogo = join(pasta, 'origem', 'Farol Livre')
  mkdirSync(join(jogo, 'dados'), { recursive: true })
  mkdirSync(baixados)
  writeFileSync(join(jogo, 'farol.exe'), Buffer.alloc(300_000, 7))
  writeFileSync(join(jogo, 'dados', 'mapa.bin'), Buffer.alloc(200_000, 9))
  torrent = join(pasta, 'farol.torrent')
  const dados = await new Promise<Uint8Array>((pronto, falhar) =>
    createTorrent(jogo, { announceList: [] }, (erro: Error | null, t: Uint8Array) => (erro ? falhar(erro) : pronto(t)))
  )
  writeFileSync(torrent, dados)
})
afterEach(async () => {
  await Promise.all(motores.map((m) => m.fechar()))
  rmSync(pasta, { recursive: true, force: true })
})

async function abrirTorrent(downloads: Downloads) {
  const aberto = await downloads.abrirArquivo()
  if (!aberto.ok || !aberto.torrent) throw new Error('o torrent não abriu')
  return aberto.torrent
}

it('baixa, avisa, para de enviar e tira da lista com os arquivos', async () => {
  const { downloads, aoTerminar, motor, estado } = criar()
  await downloads.usar(join(pasta, 'downloads-ana.json'))
  const aberto = await abrirTorrent(downloads)
  expect(aberto).toMatchObject({ nome: 'Farol Livre', tamanho: 500_000 })
  expect(aberto.arquivos).toHaveLength(2)
  // Nada é gravado antes de a pessoa confirmar.
  expect(existsSync(join(baixados, 'Farol Livre'))).toBe(false)

  expect(await downloads.comecar(aberto.id, false)).toEqual({ ok: true })
  motor().conhecer(aberto.id, await semear(aberto.id))
  await vi.waitUntil(() => aoTerminar.mock.calls.length > 0, 15_000)
  expect(aoTerminar).toHaveBeenCalledWith('Farol Livre')
  expect(estado()).toEqual(['concluido'])
  expect(readFileSync(join(baixados, 'Farol Livre', 'dados', 'mapa.bin'))).toEqual(Buffer.alloc(200_000, 9))
  expect((motor() as unknown as { torrents: Map<string, unknown> }).torrents.size).toBe(0)

  // A lista volta depois de fechar o Kymera, e o que terminou não é enviado de novo.
  const outra = criar()
  await outra.downloads.usar(join(pasta, 'downloads-ana.json'))
  expect(outra.estado()).toEqual(['concluido'])
  expect(await outra.downloads.remover(aberto.id, true)).toEqual({ ok: true })
  expect(lixo).toEqual([join(baixados, 'Farol Livre')])
  expect(await outra.downloads.ver()).toEqual([])
}, 30_000)

it('não troca arquivos que a pessoa já tem', async () => {
  const { downloads } = criar()
  await downloads.usar(join(pasta, 'downloads.json'))
  mkdirSync(join(baixados, 'Farol Livre'))
  const { id } = await abrirTorrent(downloads)
  expect(await downloads.comecar(id, false)).toMatchObject({ ok: false, erro: expect.stringContaining('Já existe') })
  expect(await downloads.ver()).toEqual([])
})

it('pausa, continua e para quando a pessoa sai da conta', async () => {
  const { downloads, motor, estado } = criar()
  const arquivo = join(pasta, 'downloads-ana.json')
  const ativos = () => (motor() as unknown as { torrents: Map<string, unknown> }).torrents.size
  await downloads.usar(arquivo)
  const { id } = await abrirTorrent(downloads)
  await downloads.comecar(id, true)
  expect(await downloads.abrirArquivo()).toMatchObject({ ok: false, erro: expect.stringContaining('já está') })
  await downloads.pausar(id)
  expect(estado()).toEqual(['pausado'])
  expect(ativos()).toBe(0)
  await downloads.continuar(id)
  expect(ativos()).toBe(1)
  await downloads.usar(null)
  expect(estado()).toEqual([])
  expect(ativos()).toBe(0)
  await downloads.usar(arquivo)
  await vi.waitUntil(() => ativos() === 1)
  expect((await downloads.ver())[0]).toMatchObject({ id, compartilhar: true })
})

it('envia o que já terminou sem mexer no que mudou no disco', async () => {
  const { downloads, motor } = criar()
  await downloads.usar(join(pasta, 'downloads.json'))
  const { id } = await abrirTorrent(downloads)
  await downloads.comecar(id, true)
  await downloads.pausar(id)
  cpSync(join(pasta, 'origem', 'Farol Livre'), join(baixados, 'Farol Livre'), { recursive: true })
  await downloads.continuar(id)
  await vi.waitUntil(async () => (await downloads.ver())[0]?.estado === 'compartilhando', 10_000)

  await downloads.compartilhar(id, false)
  const mapa = join(baixados, 'Farol Livre', 'dados', 'mapa.bin')
  writeFileSync(mapa, 'save da pessoa')
  await downloads.compartilhar(id, true)
  motor().conhecer(id, await semear(id))
  await new Promise((pronto) => setTimeout(pronto, 2000))
  expect(readFileSync(mapa, 'utf8')).toBe('save da pessoa')
}, 20_000)

it('explica torrents e links que não servem', async () => {
  const { downloads } = criar()
  await downloads.usar(join(pasta, 'downloads.json'))
  writeFileSync(torrent, 'isto não é um torrent')
  expect(await downloads.abrirArquivo()).toMatchObject({ ok: false, erro: expect.stringContaining('não conseguiu ler') })
  for (const link of ['https://exemplo.com/jogo', 'magnet:?dn=sem-hash']) {
    expect(await downloads.abrirMagnet(link)).toMatchObject({ ok: false, erro: expect.stringContaining('link magnet') })
  }
})

it('desiste de procurar um link quando ninguém responde ou a pessoa cancela', async () => {
  const link = `magnet:?xt=urn:btih:${'a'.repeat(40)}`
  const motor = motorDeTeste({ esperaDoMagnetMs: 50 })
  await expect(motor.abrir(link)).rejects.toMatchObject({ code: 'NINGUEM_RESPONDEU' })
  const lento = motorDeTeste()
  const procura = expect(lento.abrir(link)).rejects.toMatchObject({ code: 'DESISTIU' })
  await vi.waitUntil(() => (lento as unknown as { procurando: unknown }).procurando)
  await lento.desistir()
  await procura
})
