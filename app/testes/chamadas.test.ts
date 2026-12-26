import { describe, expect, it, vi } from 'vitest'
import type { AvisoDaVoz, EstadoDaVoz } from '../src/compartilhado/api'
import { ligacoesQueFaltam, SAIDA, type ObjetoDoPipeWire } from '../src/main/pipewire'
import { Voz } from '../src/main/voz'
import { Campainha } from '../src/renderer/src/voz/campainha'
import { ALTURAS_DE_QUEM_VE, ateOLiberado, guardarQualidade, lerQualidade, limitesDoEnvio, qualidadeEscolhida, SEM_LIMITE, taxaDaImagem } from '../src/renderer/src/voz/qualidade'
import { ajustarOpus, ocultarIp } from '../src/renderer/src/voz/sdp'
import { mudarVista, quemTransmite, SEM_VISTA, type Vista } from '../src/renderer/src/voz/vistas'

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
  const bia = { id: 'bia', nome: 'Bia', avatar: null, mudo: false, surdo: false, tela: false, camera: false, entrou: 1 }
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
    const agora = { mudo: false, surdo: false, tela: false, camera: false }
    const recusada = criar(() => new Error('Fora.', { cause: 410 }))
    expect(await recusada.voz.manter('b', agora)).toEqual({ ok: false, erro: 'Fora.', acabou: true })
    const semInternet = criar(() => new Error('Sem internet.', { cause: 0 }))
    expect(await semInternet.voz.manter('b', agora)).toEqual({ ok: false, erro: 'Sem internet.' })
  })

  it('sai da chamada ao fechar o aplicativo', async () => {
    const { voz, pedidos } = criar(() => ({ bilhete: 'b', rele: null, pessoas: [], quando: 1 }))
    await voz.despedir()
    expect(pedidos).toEqual([])
    await voz.entrar({ canal: 1 }, { mudo: false, surdo: false, oculto: false, camera: false })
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

describe('qualidade da tela', () => {
  it('divide a internet entre quem vê a tela', () => {
    const tela = { altura: 1080, quadros: 30 }
    expect([0, 1, 2, 6].map((n) => taxaDaImagem(tela, n))).toEqual([5_000_000, 5_000_000, 5_000_000, 2_000_000])
    expect(taxaDaImagem({ altura: 1080, quadros: 60 }, 1)).toBeGreaterThan(taxaDaImagem(tela, 1))
    // O navegador entrega 478 linhas no lugar de 480.
    expect(taxaDaImagem({ altura: 478, quadros: 30 }, 1)).toBe(taxaDaImagem({ altura: 480, quadros: 30 }, 1))
  })

  it('usa o menor entre o que cada lado escolheu, sem nunca aumentar a imagem', () => {
    const base = { minha: { altura: 1080, quadros: 60 }, pedida: SEM_LIMITE, fonte: 1440, quantosVeem: 1 }
    expect(limitesDoEnvio(base)).toMatchObject({ maxFramerate: 60, scaleResolutionDownBy: 1440 / 1080 })
    const pedindo = limitesDoEnvio({ ...base, pedida: { altura: 360, quadros: 15 } })
    expect(pedindo).toMatchObject({ maxFramerate: 15, scaleResolutionDownBy: 4 })
    expect(limitesDoEnvio({ ...base, fonte: 720 }).scaleResolutionDownBy).toBe(1)
    expect(limitesDoEnvio({ ...base, minha: SEM_LIMITE, fonte: null }).scaleResolutionDownBy).toBe(1)
  })

  it('não confia no que vem do outro aparelho', () => {
    expect(lerQualidade({ altura: 1, quadros: 1e9 })).toEqual({ altura: 144, quadros: 240 })
    for (const lixo of [null, 'x', { altura: '720', quadros: NaN }]) expect(lerQualidade(lixo)).toEqual(SEM_LIMITE)
  })

  it('só transmite em 720p a 60 FPS, mesmo que a escolha antiga ou o pedido sejam maiores', () => {
    const guardado = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (c: string) => guardado.get(c) ?? null, setItem: (c: string, v: string) => guardado.set(c, v) })
    const liberada = { altura: 720, quadros: 60 }
    expect(qualidadeEscolhida()).toEqual(liberada)
    for (const antiga of [SEM_LIMITE, { altura: 1080, quadros: 30 }, { altura: 480, quadros: 15 }]) {
      guardarQualidade(antiga)
      expect(qualidadeEscolhida()).toEqual(liberada)
    }
    vi.unstubAllGlobals()

    // Quem assiste também segura as versões antigas, que ainda escolhem 1080p ou mais.
    expect(ateOLiberado(SEM_LIMITE)).toEqual(liberada)
    expect(ateOLiberado({ altura: 1080, quadros: null })).toEqual(liberada)
    expect(ateOLiberado({ altura: 480, quadros: 15 })).toEqual({ altura: 480, quadros: 15 })
    expect(Math.max(...ALTURAS_DE_QUEM_VE)).toBe(720)
    expect(limitesDoEnvio({ minha: liberada, pedida: SEM_LIMITE, fonte: 1440, quantosVeem: 1 })).toEqual({
      maxBitrate: 4_500_000,
      maxFramerate: 60,
      scaleResolutionDownBy: 2
    })
  })
})

describe('o que a sala mostra', () => {
  const caio = { id: 'caio', eu: false, tela: true }
  const duda = { id: 'duda', eu: false, tela: true }
  const ana = { id: 'ana', eu: true, tela: true }
  const resumir = ({ modo, destaque, vendo, semSom }: Vista) => ({ modo, destaque, vendo: [...vendo], semSom: [...semSom] })

  it('mostra uma transmissão grande, e no Multiview só ela toca', () => {
    const pessoas = [ana, caio, duda]
    expect(quemTransmite(pessoas).map((p) => p.id)).toEqual(['caio', 'duda', 'ana'])
    const destaque = mudarVista(SEM_VISTA, pessoas, { modo: 'destaque' })
    expect(resumir(destaque)).toEqual({ modo: 'destaque', destaque: 'caio', vendo: ['caio'], semSom: [] })
    const multiview = mudarVista(destaque, pessoas, { modo: 'multiview' })
    expect(resumir(multiview)).toEqual({ modo: 'multiview', destaque: 'caio', vendo: ['caio', 'duda'], semSom: ['duda'] })
    // O som acompanha a que fica grande.
    expect(resumir(mudarVista(multiview, pessoas, { destaque: 'duda' }))).toMatchObject({ destaque: 'duda', semSom: ['caio'] })
    // Do mesmo tamanho, continua tocando a mesma.
    expect(resumir(mudarVista(multiview, pessoas, { destaque: null }))).toMatchObject({ destaque: null, semSom: ['duda'] })
  })

  it('ver a própria tela não traz a de ninguém', () => {
    expect(resumir(mudarVista(SEM_VISTA, [ana, caio], { modo: 'destaque', destaque: 'ana' }))).toMatchObject({ destaque: 'ana', vendo: [] })
  })

  it('passa para outra quando uma acaba, e volta para a sala quando acabam todas', () => {
    const vendo = mudarVista(SEM_VISTA, [caio, duda], { modo: 'destaque', destaque: 'duda' })
    expect(resumir(mudarVista(vendo, [caio, { ...duda, tela: false }]))).toMatchObject({ modo: 'destaque', destaque: 'caio' })
    expect(resumir(mudarVista(vendo, []))).toEqual({ modo: 'sala', destaque: null, vendo: [], semSom: [] })
    // Quem abre a tela sem ninguém transmitindo fica nela.
    expect(mudarVista(SEM_VISTA, [], { modo: 'multiview' }).modo).toBe('multiview')
  })

  it('uma transmissão nova no Multiview chega sem som', () => {
    const antes = mudarVista(SEM_VISTA, [caio], { modo: 'multiview' })
    expect(resumir(mudarVista(antes, [caio, duda]))).toMatchObject({ destaque: 'caio', vendo: ['caio', 'duda'], semSom: ['duda'] })
  })
})

describe('campainha', () => {
  const pessoa = (id: string, entrou: number) => ({
    id,
    nome: id,
    avatar: null,
    mudo: false,
    surdo: false,
    tela: false,
    camera: false,
    entrou,
    eu: id === 'ana'
  })
  const criar = () => {
    const campainha = new Campainha()
    const receber = (...pessoas: ReturnType<typeof pessoa>[]) => {
      campainha.receber({ disponivel: true, chamadas: pessoas.length > 0 ? [{ amigo: 'bia', pessoas }] : [] })
      return campainha.ligando
    }
    return { campainha, receber }
  }

  it('não toca quando a pessoa desliga e o amigo ainda está na sala', () => {
    const { receber } = criar()
    expect(receber(pessoa('bia', 5))).toBe('bia')
    expect(receber(pessoa('bia', 5), pessoa('ana', 6))).toBeNull()
    expect(receber(pessoa('bia', 5))).toBeNull()
    expect(receber()).toBeNull()
  })

  it('também não toca para quem fez a ligação', () => {
    const { receber } = criar()
    expect(receber(pessoa('ana', 5))).toBeNull()
    expect(receber(pessoa('ana', 5), pessoa('bia', 6))).toBeNull()
    expect(receber(pessoa('bia', 6))).toBeNull()
  })

  it('toca de novo quando o amigo liga outra vez, e deixa voltar quem caiu', () => {
    const { receber } = criar()
    receber(pessoa('bia', 5), pessoa('ana', 6))
    receber(pessoa('bia', 5))
    // A volta não muda a entrada do amigo.
    expect(receber(pessoa('bia', 5), pessoa('ana', 9))).toBeNull()
    receber()
    expect(receber(pessoa('bia', 20))).toBe('bia')
  })

  it('cala a ligação recusada, e vale o que a chamada sabe se o aviso do servidor se perder', () => {
    const { campainha, receber } = criar()
    receber(pessoa('bia', 5))
    campainha.recusar('bia')
    expect(campainha.ligando).toBeNull()
    campainha.atender('bia', [pessoa('ana', 9), pessoa('bia', 8)])
    expect(receber(pessoa('bia', 8))).toBeNull()
    expect(receber(pessoa('bia', 30))).toBe('bia')
  })
})
