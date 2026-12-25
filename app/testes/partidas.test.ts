import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chaveDoJogo, formatarQuando, partidasNoTexto } from '../src/compartilhado/partida'
import { LEMBRETE_MS, Partidas } from '../src/main/partidas'

const AGORA = new Date('2026-12-24T18:00:00.000Z')
const daqui = (minutos: number) => new Date(AGORA.getTime() + minutos * 60_000).toISOString()

const criarPartida = (mais = {}) => ({
  codigo: 'ABCD2345',
  nome: 'Comboio noturno',
  jogo: { nome: 'Farol', appId: '100' },
  quando: daqui(60),
  vagas: 4,
  lembrar: true,
  servidor: null,
  minha: false,
  dono: 'Bia',
  vai: true,
  voz: null,
  pessoas: [{ id: 'bia', nome: 'Bia', avatar: 'https://foto/1' }],
  ...mais
})

function criar({ soSteam = false } = {}) {
  const servidor = {
    partidas: [criarPartida()] as ReturnType<typeof criarPartida>[],
    partilha: { com: null as string | null, ocultos: [] as string[] },
    ligada: true,
    falha: false
  }
  const jogos = [{ nome: 'Farol™', appId: '100' as string | null }, { nome: 'Maré', appId: null }]
  const pedidos: [string, string, any][] = []
  const aoMudar = vi.fn()
  const aoMudarPartida = vi.fn()
  const aoLembrar = vi.fn()
  const partidas = new Partidas({
    async pedir(metodo, caminho, corpo): Promise<any> {
      pedidos.push([metodo, caminho, corpo])
      if (servidor.falha) return { ok: false, erro: 'Sem internet.' }
      const dados = (d: unknown) => ({ ok: true, dados: structuredClone(d) })
      if (caminho === '/partilha' && metodo === 'GET') return dados(servidor.partilha)
      if (caminho === '/partilha') return dados({ ok: true })
      if (caminho === '/partilha/jogos') return dados({ ligada: servidor.ligada })
      if (caminho === '/partidas' && metodo === 'GET') return dados({ partidas: servidor.partidas })
      if (caminho === '/comuns') return dados({ faltam: ['caio'], jogos: [{ nome: 'Farol', appId: '100' }, { nome: 'Maré', appId: null }] })
      const partida = servidor.partidas.find((p) => caminho.endsWith(p.codigo))
      return partida ? dados({ partida }) : { ok: false, erro: 'Sumiu.', status: 404 }
    },
    aoMudar,
    aoMudarPartida,
    aoLembrar,
    soSteam,
    jogos: () => jogos,
    imagens: (appId) => ({ capa: `capa/${appId}`, arte: `arte/${appId}` }),
    foto: (pessoa) => `foto/${pessoa}`
  })
  const feitos = (caminho: string, metodo = 'GET') => pedidos.filter(([m, c]) => m === metodo && c === caminho)
  return { partidas, servidor, jogos, aoMudar, aoMudarPartida, aoLembrar, feitos }
}
const passar = (minutos: number) => vi.advanceTimersByTimeAsync(minutos * 60_000)

beforeEach(() => void vi.useFakeTimers({ now: AGORA }))
afterEach(() => void vi.useRealTimers())

describe('partidas', () => {
  it('traz a lista com as imagens e as fotos que a interface pode abrir', async () => {
    const { partidas, aoMudar } = criar()
    partidas.ligar(true)
    await passar(0)
    const [lista] = aoMudar.mock.lastCall!
    expect(lista[0]).toMatchObject({
      jogo: { nome: 'Farol', capa: 'capa/100', arte: 'arte/100' },
      pessoas: [{ avatar: 'foto/bia' }]
    })
    partidas.ligar(false)
    expect(await partidas.listar()).toEqual([])
  })

  it('busca a lista só quando a partida é da pessoa, e avisa os cartões uma vez', async () => {
    const { partidas, aoMudarPartida, feitos } = criar()
    partidas.ligar(true)
    await passar(0)
    partidas.ouvir({ tipo: 'partida', partida: 'ZZZZ9999' })
    partidas.ouvir({ tipo: 'mensagem', canal: 1 })
    await passar(1)
    expect(aoMudarPartida.mock.calls).toEqual([['ZZZZ9999']])
    const antes = feitos('/partidas').length
    partidas.ouvir({ tipo: 'partida', partida: 'ABCD2345', minha: true })
    partidas.ouvir({ tipo: 'partida', partida: 'ABCD2345' })
    await passar(1)
    expect(aoMudarPartida).toHaveBeenCalledTimes(2)
    expect(feitos('/partidas').length).toBe(antes + 1)
  })

  it('lembra 10 minutos antes, uma vez, só de quem vai', async () => {
    const { partidas, servidor, aoLembrar } = criar()
    servidor.partidas = [
      criarPartida(),
      criarPartida({ codigo: 'NAOVAI22', vai: false }),
      criarPartida({ codigo: 'SEMAVISO', lembrar: false })
    ]
    partidas.ligar(true)
    await passar(49)
    expect(aoLembrar).not.toHaveBeenCalled()
    await passar(2)
    partidas.conectou()
    await passar(20)
    expect(aoLembrar.mock.calls.map(([p]) => p.codigo)).toEqual(['ABCD2345'])
  })

  it('não lembra de uma partida cancelada nem da conta de quem saiu', async () => {
    const { partidas, servidor, aoLembrar } = criar()
    partidas.ligar(true)
    await passar(1)
    servidor.partidas = []
    await passar(60)
    servidor.partidas = [criarPartida({ codigo: 'OUTRA222', quando: daqui(120) })]
    partidas.conectou()
    await passar(1)
    partidas.ligar(false)
    await passar(120)
    expect(aoLembrar).not.toHaveBeenCalled()
  })

  it('avisa quem abre o Kymera em cima da hora, mas não quem acaba de marcar', async () => {
    const { partidas, servidor, aoLembrar } = criar()
    servidor.partidas = [criarPartida({ quando: daqui(5) })]
    partidas.ligar(true)
    await passar(1)
    expect(aoLembrar).toHaveBeenCalledOnce()
    servidor.partidas.push(criarPartida({ codigo: 'NOVA2345', quando: daqui(4 + LEMBRETE_MS / 120_000) }))
    partidas.conectou()
    await passar(1)
    expect(aoLembrar).toHaveBeenCalledOnce()
  })
})

describe('jogos em comum', () => {
  it('não manda nenhum jogo de quem não escolheu compartilhar', async () => {
    const { partidas, feitos } = criar()
    partidas.ligar(true)
    await passar(1)
    partidas.jogosMudaram()
    await passar(1)
    expect(feitos('/partilha')).toHaveLength(1)
    expect(feitos('/partilha/jogos', 'PUT')).toEqual([])
  })

  it('manda a escolha e os jogos ocultos no mesmo pedido', async () => {
    const { partidas, feitos } = criar({ soSteam: true })
    partidas.ligar(true)
    expect(await partidas.compartilhar('amigos', ['farol'])).toEqual({ ok: true })
    expect(feitos('/partilha', 'PUT')[0]![2]).toEqual({
      com: 'amigos',
      soSteam: true,
      jogos: [
        { nome: 'Farol™', appId: '100', oculto: true },
        { nome: 'Maré', appId: null, oculto: false }
      ]
    })
    await partidas.compartilhar(null, [])
    expect(feitos('/partilha', 'PUT')[1]![2]).toMatchObject({ com: null, jogos: [] })
  })

  it('manda a lista de novo só quando ela muda, sem mexer nos ocultos', async () => {
    const { partidas, servidor, jogos, feitos } = criar()
    servidor.partilha.com = 'amigos'
    partidas.ligar(true)
    await passar(1)
    partidas.jogosMudaram()
    await passar(1)
    expect(feitos('/partilha/jogos', 'PUT').map(([, , corpo]) => corpo.jogos)).toEqual([
      [{ nome: 'Farol™', appId: '100' }, { nome: 'Maré', appId: null }]
    ])
    jogos.pop()
    partidas.jogosMudaram()
    await passar(1)
    expect(feitos('/partilha/jogos', 'PUT')).toHaveLength(2)
    // Uma biblioteca que ainda não carregou não apaga a lista.
    jogos.pop()
    partidas.jogosMudaram()
    await passar(1)
    expect(feitos('/partilha/jogos', 'PUT')).toHaveLength(2)
  })

  it('para de mandar quando a pessoa desligou em outro aparelho', async () => {
    const { partidas, servidor, jogos, feitos } = criar()
    servidor.partilha.com = 'amigos'
    servidor.ligada = false
    partidas.ligar(true)
    await passar(1)
    jogos.push({ nome: 'Novo', appId: null })
    partidas.jogosMudaram()
    await passar(1)
    expect(feitos('/partilha/jogos', 'PUT')).toHaveLength(1)
  })

  it('mostra a escolha com os jogos daqui e os que há em comum com as imagens', async () => {
    const { partidas, servidor } = criar()
    servidor.partilha = { com: 'servidores', ocultos: ['FAROL', 'Só no outro computador'] }
    expect(await partidas.verPartilha()).toEqual({
      ok: true,
      partilha: { com: 'servidores', jogos: [{ nome: 'Farol™', oculto: true }, { nome: 'Maré', oculto: false }] }
    })
    expect(await partidas.emComum(['bia', 'caio'])).toMatchObject({
      faltam: ['caio'],
      jogos: [{ nome: 'Farol', capa: 'capa/100' }, { nome: 'Maré', capa: null }]
    })
  })
})

describe('texto das partidas', () => {
  it('acha os links sem repetir e sem confundir com convites', () => {
    const texto =
      'Bora jogar Farol? Noite: https://kymera.ornsoft.com.br/partida/ABCD2345 kymera://partida/abcd2345 https://kymera.ornsoft.com.br/convite/ZZZZ9999 https://kymera.ornsoft.com.br/partida/ABCD23456'
    expect(partidasNoTexto(texto)).toEqual(['ABCD2345'])
  })

  it('reconhece o mesmo jogo em lojas diferentes', () => {
    expect(chaveDoJogo('Pokémon™ GO')).toBe(chaveDoJogo('Pokémon Go'))
    expect(chaveDoJogo('!!!')).toBe('!!!')
  })

  it('diz o dia de um jeito curto', () => {
    const agora = new Date(2026, 11, 24, 12)
    expect(formatarQuando(new Date(2026, 11, 24, 20, 30).toISOString(), agora)).toBe('Hoje, 20:30')
    expect(formatarQuando(new Date(2026, 11, 25, 0, 5).toISOString(), agora)).toBe('Amanhã, 00:05')
    expect(formatarQuando(new Date(2026, 11, 28, 9).toISOString(), agora)).toBe('seg, 28/12, 09:00')
  })
})
