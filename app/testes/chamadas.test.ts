import { describe, expect, it } from 'vitest'
import type { AvisoDaVoz, EstadoDaVoz } from '../src/compartilhado/api'
import { ligacoesQueFaltam, SAIDA, type ObjetoDoPipeWire } from '../src/main/pipewire'
import { Voz } from '../src/main/voz'
import { ajustarOpus, ocultarIp, taxaDaTela } from '../src/renderer/src/voz/sdp'

describe('som da tela no Linux', () => {
  const objeto = (tipo: string, id: number, props: Record<string, unknown>): ObjetoDoPipeWire => ({
    id,
    type: `PipeWire:Interface:${tipo}`,
    info: { props }
  })
  const porta = (id: number, no: number, canal: string, direcao = 'out') =>
    objeto('Port', id, { 'node.id': no, 'audio.channel': canal, 'port.direction': direcao })
  const programa = (id: number, processo: number, mais = {}) =>
    objeto('Node', id, { 'media.class': 'Stream/Output/Audio', 'application.process.id': processo, ...mais })
  const saida = [objeto('Node', 1, { 'node.name': SAIDA, 'media.class': 'Audio/Sink' }), porta(11, 1, 'FL', 'in'), porta(12, 1, 'FR', 'in')]

  it('liga cada programa, menos o Kymera e os efeitos', () => {
    const objetos = [
      ...saida,
      programa(2, 500),
      porta(21, 2, 'FL'),
      porta(22, 2, 'FR'),
      programa(3, 900),
      porta(31, 3, 'FL'),
      programa(4, 501, { 'node.link-group': 'eco' }),
      porta(41, 4, 'FL')
    ]
    expect(ligacoesQueFaltam(objetos, new Set([900]))).toEqual([
      [21, 11],
      [22, 12]
    ])
  })

  it('leva o som mono para os dois lados e não repete ligações', () => {
    const objetos = [
      ...saida,
      programa(2, 500),
      porta(21, 2, 'MONO'),
      objeto('Link', 90, { 'link.output.port': 21, 'link.input.port': 11 })
    ]
    expect(ligacoesQueFaltam(objetos, new Set())).toEqual([[21, 12]])
  })

  it('reconhece o Kymera pelo cliente quando o programa não diz o processo', () => {
    const objetos = [
      ...saida,
      objeto('Client', 7, { 'pipewire.sec.pid': 900 }),
      objeto('Node', 2, { 'media.class': 'Stream/Output/Audio', 'client.id': 7 }),
      porta(21, 2, 'FL')
    ]
    expect(ligacoesQueFaltam(objetos, new Set([900]))).toEqual([])
  })

  it('não faz nada sem a saída', () => {
    expect(ligacoesQueFaltam([programa(2, 500), porta(21, 2, 'FL')], new Set())).toEqual([])
  })
})

describe('chamadas', () => {
  const bia = { id: 'bia', nome: 'Bia', avatar: null, mudo: false, surdo: false, tela: false, entrou: 1 }
  const criar = (responder: (metodo: string, caminho: string) => unknown = () => ({})) => {
    const estados: EstadoDaVoz[] = []
    const avisos: AvisoDaVoz[] = []
    const pedidos: string[] = []
    const voz = new Voz({
      pedir: async (metodo, caminho) => {
        pedidos.push(`${metodo} ${caminho}`)
        const dados = responder(metodo, caminho)
        return (dados instanceof Error ? { ok: false, erro: dados.message, status: Number(dados.cause) } : { ok: true, dados }) as never
      },
      aoMudar: (e) => estados.push(e),
      aoAvisar: (a) => avisos.push(a)
    })
    return { voz, estados, avisos, pedidos }
  }

  it('conta quem está ligando e ignora um aviso atrasado', () => {
    const { voz, estados, avisos } = criar()
    voz.receber({ eu: 'ana', voz: true, chamadas: [] })
    voz.ouvirAviso({ tipo: 'voz', amigo: 'bia', pessoas: [bia], quando: 5 } as never)
    expect(estados.at(-1)).toEqual({ disponivel: true, chamadas: [{ amigo: 'bia', pessoas: [{ ...bia, eu: false }] }] })
    voz.ouvirAviso({ tipo: 'voz', amigo: 'bia', pessoas: [], quando: 6 } as never)
    voz.ouvirAviso({ tipo: 'voz', amigo: 'bia', pessoas: [bia], quando: 5 } as never)
    expect(estados.at(-1)!.chamadas).toEqual([])
    expect(avisos).toHaveLength(2)
  })

  it('acaba a chamada em uma recusa, e não em uma falha da internet', async () => {
    const agora = { mudo: false, surdo: false, tela: false }
    const recusada = criar(() => new Error('Fora.', { cause: 410 }))
    expect(await recusada.voz.manter('b', agora)).toEqual({ ok: false, erro: 'Fora.', acabou: true })
    const semInternet = criar(() => new Error('Sem internet.', { cause: 0 }))
    expect(await semInternet.voz.manter('b', agora)).toEqual({ ok: false, erro: 'Sem internet.' })
  })

  it('sai da chamada ao fechar o aplicativo', async () => {
    const { voz, pedidos } = criar(() => ({ bilhete: 'b', rele: null, pessoas: [], quando: 1 }))
    await voz.despedir()
    expect(pedidos).toEqual([])
    await voz.entrar({ canal: 1 }, { mudo: false, surdo: false, oculto: false })
    await voz.despedir()
    expect(pedidos).toEqual(['POST /voz/entrar', 'DELETE /voz'])
  })
})

it('muda o Opus só da faixa pedida', () => {
  const faixa = (mid: number) => `m=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:${mid}\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 useinbandfec=1\r\n`
  const sdp = ajustarOpus(`v=0\r\n${faixa(0)}${faixa(1)}`, [null, 'stereo=1'])
  expect(sdp).toBe(`v=0\r\n${faixa(0)}${faixa(1).replace('fec=1', 'fec=1;stereo=1')}`)
})

describe('IP oculto', () => {
  const inicio = 'v=0\r\nc=IN IP4 203.0.113.7\r\nm=audio 9 X 111\r\nc=IN IP6 2001:db8::7\r\na=rtcp:9 IN IP4 203.0.113.7\r\n'
  const direto = [
    'a=candidate:1 1 udp 2 192.168.0.7 5000 typ host generation 0\r\n',
    'a=candidate:2 1 udp 1 203.0.113.7 5001 typ srflx raddr 192.168.0.7 rport 5000\r\n'
  ].join('')

  it('só deixa passar o caminho do servidor no meio', () => {
    const pelo = 'a=candidate:3 1 udp 1 198.51.100.1 6000 typ relay raddr 203.0.113.7 rport 5001 generation 0\r\n'
    const limpo = ocultarIp(inicio + direto + pelo)!
    expect(limpo).toContain('198.51.100.1 6000 typ relay raddr 0.0.0.0 rport 0 generation 0')
    expect(limpo).not.toMatch(/203\.0\.113|192\.168|2001:db8/)
  })

  it('não descreve nada sem esse caminho', () => {
    expect(ocultarIp(inicio + direto)).toBeNull()
  })
})

it('divide a internet entre quem vê a tela', () => {
  expect([0, 1, 3, 7].map(taxaDaTela)).toEqual([2_500_000, 2_500_000, 2_500_000, 1_142_857])
})
