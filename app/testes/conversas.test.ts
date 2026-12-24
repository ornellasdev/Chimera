import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConversaNaTela, MensagemNaTela } from '../src/compartilhado/api'
import { Conversas } from '../src/main/conversas'
import { formatarDia, receberAntigas, receberNovas, separar } from '../src/renderer/src/mensagens'

const mensagem = (id: number, minha = false, em = '2026-02-01T12:00:00.000Z'): MensagemNaTela => ({
  id,
  minha,
  texto: `Mensagem ${id}`,
  em
})
const da = (amigo: string, id: number, novas = 1): ConversaNaTela => ({ amigo, nome: amigo, novas, ultima: mensagem(id, novas === 0) })

class Soquete {
  onopen = () => {}
  onclose = () => {}
  onmessage = (_: { data: string }) => {}
  enviados: any[] = []
  constructor(readonly endereco: string) {}
  send(texto: string) {
    this.enviados.push(JSON.parse(texto))
  }
  close = vi.fn(() => this.onclose())
  receber(event: string, payload: unknown = {}) {
    this.onmessage({ data: JSON.stringify({ topic: 'realtime:canal-da-ana', event, payload }) })
  }
  entrar() {
    this.onopen()
    this.receber('phx_reply', { status: 'ok' })
  }
}

describe('canal de avisos', () => {
  let lista: ConversaNaTela[]
  let canal: unknown
  let doCelular: unknown
  let soquetes: Soquete[]
  const pedir = vi.fn(async (_metodo: string, caminho: string): Promise<any> => {
    if (caminho === '/canal') return { ok: true, dados: { canal, firebase: doCelular } }
    if (caminho === '/conversas') return { ok: true, dados: { conversas: lista } }
    return { ok: true, dados: { id: 7 } }
  })
  const aoMudar = vi.fn()
  const aoReceber = vi.fn()
  const buscas = () => pedir.mock.calls.filter(([, caminho]) => caminho === '/conversas').length
  const passar = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    lista = [da('bia', 1)]
    canal = { endereco: 'wss://avisos', chave: 'publica', nome: 'canal-da-ana' }
    soquetes = []
    doCelular = null
  })
  afterEach(() => vi.useRealTimers())

  const criar = () =>
    new Conversas({
      pedir,
      aoMudar,
      aoReceber,
      abrirSoquete: (endereco) => {
        soquetes.push(new Soquete(endereco))
        return soquetes.at(-1) as unknown as WebSocket
      }
    })

  it('busca só quando o servidor avisa e conta o que chegou', async () => {
    const conversas = criar()
    conversas.ligar(true)
    await passar()
    expect(soquetes[0]!.endereco).toBe('wss://avisos?apikey=publica&vsn=1.0.0')
    soquetes[0]!.entrar()
    expect(soquetes[0]!.enviados[0]).toMatchObject({ topic: 'realtime:canal-da-ana', event: 'phx_join' })
    await passar()
    const antes = buscas()
    await passar(10 * 60_000)
    expect(buscas()).toBe(antes)
    expect(soquetes[0]!.enviados.at(-1)).toMatchObject({ topic: 'phoenix', event: 'heartbeat' })
    // O que já estava lá ao abrir não é novidade.
    expect(aoReceber).not.toHaveBeenCalled()

    lista = [da('bia', 2)]
    soquetes[0]!.receber('broadcast', { event: 'novidade' })
    await passar()
    expect(aoReceber).toHaveBeenCalledExactlyOnceWith(lista[0])
    expect(conversas.naTela()).toEqual(lista)
    // Ler em outro aparelho também avisa, sem ser mensagem nova.
    soquetes[0]!.receber('broadcast', { event: 'novidade' })
    await passar()
    expect(aoReceber).toHaveBeenCalledTimes(1)
  })

  it('entrega ao celular os dados do Firebase uma vez por ligação', async () => {
    const firebase = { projeto: 'p', remetente: '1', app: 'a', chave: 'c' }
    const aoTerFirebase = vi.fn()
    canal = null
    doCelular = firebase
    new Conversas({ pedir, aoMudar, aoTerFirebase }).ligar(true)
    await passar(5 * 60_000)
    expect(aoTerFirebase).toHaveBeenCalledExactlyOnceWith(firebase)
  })

  it('volta a ouvir depois de cair, cada vez com mais calma', async () => {
    criar().ligar(true)
    await passar()
    soquetes[0]!.entrar()
    soquetes[0]!.close()
    await passar(1_999)
    expect(soquetes).toHaveLength(1)
    await passar(1)
    expect(soquetes).toHaveLength(2)
    soquetes[1]!.close()
    await passar(3_999)
    expect(soquetes).toHaveLength(2)
    await passar(1)
    expect(soquetes).toHaveLength(3)
  })

  it('sem canal, busca de minuto em minuto e depois de cada envio', async () => {
    canal = null
    const conversas = criar()
    conversas.ligar(true)
    await passar()
    expect(buscas()).toBe(1)
    await passar(60_000)
    expect(buscas()).toBe(2)
    expect(await conversas.enviar('bia', { texto: 'oi' }, 'chave')).toEqual({ ok: true, id: 7 })
    await passar()
    expect(buscas()).toBe(3)
    expect(soquetes).toHaveLength(0)
  })

  it('pausar mantém a lista, e sair apaga até depois da pausa', async () => {
    const conversas = criar()
    conversas.ligar(true)
    await passar()
    soquetes[0]!.entrar()
    conversas.pausar()
    expect(soquetes[0]!.close).toHaveBeenCalled()
    const antes = buscas()
    await passar(10 * 60_000)
    expect(buscas()).toBe(antes)
    expect(soquetes).toHaveLength(1)
    expect(conversas.naTela()).toEqual(lista)
    conversas.ligar(false)
    expect(conversas.naTela()).toEqual([])
    expect(aoMudar).toHaveBeenLastCalledWith([])
  })

  it('não mostra a quem entrou a lista de quem saiu', async () => {
    const conversas = criar()
    let responder = (_: unknown) => {}
    pedir.mockImplementationOnce(() => new Promise((r) => (responder = r)))
    conversas.ligar(true)
    conversas.ligar(false)
    conversas.ligar(true)
    lista = [da('caio', 9)]
    responder({ ok: true, dados: { conversas: [da('bia', 1)] } })
    await passar()
    expect(conversas.naTela()).toEqual(lista)
    expect(aoMudar).not.toHaveBeenCalledWith([expect.objectContaining({ amigo: 'bia' })])
  })
})

describe('histórico', () => {
  const faixa = (de: number, ate: number) => Array.from({ length: ate - de + 1 }, (_, i) => mensagem(de + i))
  const ids = (h: { mensagens: MensagemNaTela[] }) => [h.mensagens[0]?.id, h.mensagens.at(-1)?.id, h.mensagens.length]

  it('junta as novas às antigas já abertas e tira as apagadas', () => {
    let h = receberNovas(null, faixa(51, 100))
    expect(h.temAntigas).toBe(true)
    h = receberAntigas(h, faixa(21, 50))
    expect([...ids(h), h.temAntigas]).toEqual([21, 100, 80, false])
    // A 60 foi apagada, então a busca traz a 51 de volta ao limite.
    h = receberNovas(h, faixa(51, 101).filter((m) => m.id !== 60))
    expect([...ids(h), h.temAntigas]).toEqual([21, 101, 80, false])
    expect(h.mensagens.some((m) => m.id === 60)).toBe(false)
  })

  it('não esconde um buraco no meio', () => {
    const h = receberNovas(receberNovas(null, faixa(1, 10)), faixa(61, 110))
    expect([...ids(h), h.temAntigas]).toEqual([61, 110, 50, true])
  })

  it('separa por dia, por pessoa e por pausa', () => {
    const base = mensagem(1, true, '2026-02-01T12:00:00.000Z')
    expect(separar(undefined, base)).toEqual({ novoDia: true, novoBloco: true })
    expect(separar(base, mensagem(2, true, '2026-02-01T12:05:00.000Z')).novoBloco).toBe(false)
    expect(separar(base, mensagem(2, true, '2026-02-01T12:11:00.000Z')).novoBloco).toBe(true)
    expect(separar(base, mensagem(2, false, '2026-02-01T12:01:00.000Z')).novoBloco).toBe(true)
    const agora = new Date(2026, 1, 2, 9)
    expect(formatarDia(new Date(2026, 1, 1, 23).toISOString(), agora)).toBe('Ontem')
    expect(formatarDia(new Date(2025, 11, 25).toISOString(), agora)).toContain('2025')
  })
})
