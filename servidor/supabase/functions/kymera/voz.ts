import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import type { Variaveis } from './contas.ts'
import { canalDaPessoa, NUMERO, UUID, type Aviso, type Campainha } from './conversas.ts'
import { acordarPessoa, type Despertador } from './despertador.ts'
import type { Descricao, Estudio, Faixa } from './estudio.ts'
import { canalDoServidor } from './servidores.ts'

/** A Cloudflare dá 1.000 GB por mês. A folga cobre o que ela demora a contar. */
const USO_MAXIMO = 850e9
const SDP_MAXIMO = 200_000
const FAIXAS_POR_VEZ = 24
const MID = /^[\w-]{1,16}$/
const FAIXAS = ['voz', 'tela', 'som']

const RECUSAS: Record<string, string> = {
  canal: 'Essa sala não existe mais.',
  amigo: 'Vocês não são mais amigos.',
  lotada: 'A sala já tem 8 pessoas, que é o limite.',
  fora: 'Você não está mais nessa chamada.',
  desligada: 'As chamadas ainda não estão ligadas no Kymera.',
  gasto: 'As chamadas do Kymera chegaram ao limite grátis do mês. Elas voltam sozinhas nos próximos dias.'
}

const booleano = (valor: unknown) => (typeof valor === 'boolean' ? valor : null)
const lerSdp = (valor: unknown) => (typeof valor === 'string' && valor.length > 0 && valor.length <= SDP_MAXIMO ? valor : null)
const naTela = (descricao?: Descricao) => descricao?.sdp ?? null

/** Fecha as conexões que sobraram e avisa as salas em que alguém sumiu. */
export type Faxina = () => Promise<void>

export function criarVoz(
  banco: Banco,
  segredo: string,
  campainha: Campainha | null,
  despertador: Despertador | null,
  estudio: Estudio | null
) {
  const app = new Hono<{ Variables: Variaveis }>()

  /** Conta a todos quem está na sala. Devolve o mesmo para quem pediu. */
  async function avisar(sala: string) {
    const [agora, ouvintes] = await Promise.all([
      banco('ver_sala', { p_sala: sala }),
      banco('ouvintes_da_sala', { p_sala: sala })
    ])
    const avisos: Aviso[] = []
    if (ouvintes?.amigos) {
      const [a, b] = ouvintes.amigos as [string, string]
      for (const [pessoa, amigo] of [[a, b], [b, a]] as const) {
        avisos.push({ canal: canalDaPessoa(segredo, pessoa), dados: { tipo: 'voz', amigo, ...agora } })
      }
    } else if (ouvintes) {
      const { canal, servidor, giro } = ouvintes
      avisos.push({ canal: canalDoServidor(segredo, servidor, giro), dados: { tipo: 'voz', canal, ...agora } })
    }
    if (avisos.length > 0) await campainha?.tocar(avisos).catch((erro) => console.error('Campainha:', erro))
    return agora
  }

  const limpar = async (todos = false) => {
    if (!estudio) return
    const { salas, sessoes } = (await banco('limpar_voz', { p_todos: todos })) as { salas: string[]; sessoes: string[] }
    await Promise.all([
      ...salas.map(avisar),
      // A conexão de quem já saiu costuma não existir mais.
      ...sessoes.map((s) => estudio.encerrar(s).catch(() => {}))
    ])
  }
  const faxina: Faxina = () => limpar().catch((erro) => console.error('Faxina da voz:', erro))

  /** Falso perto do limite grátis, ou sem saber o gasto há mais de uma hora. Aí todas as chamadas acabam. */
  async function podeGastar(estudio: Estudio): Promise<boolean> {
    let uso = (await banco('ver_uso_da_voz', {})) as { conferir: boolean; bytes: number; recente: boolean }
    if (uso.conferir) {
      try {
        const bytes = Math.round(await estudio.verUso())
        await banco('guardar_uso_da_voz', { p_bytes: bytes })
        uso = { conferir: false, bytes, recente: true }
      } catch (erro) {
        console.error('Uso da voz:', erro)
      }
    }
    if (uso.recente && uso.bytes < USO_MAXIMO) return true
    await limpar(true)
    return false
  }

  const recusar = (motivo: string) => Response.json({ erro: RECUSAS[motivo] }, { status: motivo === 'fora' ? 410 : 400 })

  app.use('/voz/*', async (_, next) => {
    if (!estudio) return recusar('desligada')
    await next()
  })

  /** Entra na sala de um canal ou liga para um amigo, já enviando o microfone. */
  app.post('/voz/entrar', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const canal = NUMERO.test(String(corpo?.canal ?? '')) ? corpo.canal : null
    const amigo = canal === null && UUID.test(corpo?.amigo ?? '') ? corpo.amigo : null
    const sdp = lerSdp(corpo?.oferta)
    if ((canal === null && amigo === null) || !sdp || !MID.test(corpo.mid)) return c.json({ erro: 'Pedido inválido.' }, 400)
    if (!(await podeGastar(estudio!))) return recusar('gasto')
    const eu = (await c.get('conta')()).id
    const bilhete = randomUUID()
    const { sala, antes, recusa } = await banco('entrar_na_voz', {
      p_eu: eu,
      p_canal: canal,
      p_amigo: amigo,
      p_bilhete: bilhete
    })
    if (recusa) return recusar(recusa)
    let resposta
    try {
      const sessao = await estudio!.criarSessao()
      resposta = await estudio!.abrirFaixas(sessao, [{ location: 'local', mid: corpo.mid, trackName: 'voz' }], {
        type: 'offer',
        sdp
      })
      if (!resposta.sessionDescription || resposta.tracks.some((t) => t.errorCode)) throw new Error('Cloudflare recusou o microfone.')
      const confirmado = await banco('confirmar_voz', {
        p_eu: eu,
        p_bilhete: bilhete,
        p_sessao: sessao,
        p_mudo: corpo.mudo === true,
        p_surdo: corpo.surdo === true
      })
      // A pessoa entrou em outra chamada enquanto esta abria.
      if (!confirmado) {
        await estudio!.encerrar(sessao).catch(() => {})
        return recusar('fora')
      }
    } catch (erro) {
      await banco('sair_da_voz', { p_eu: eu, p_bilhete: bilhete })
      throw erro
    }
    const [agora] = await Promise.all([avisar(sala), antes && avisar(antes), faxina()])
    // Com o aplicativo aberto, o aviso da sala já faz o telefone do amigo tocar.
    if (amigo && agora.pessoas.length === 1) await acordarPessoa(banco, despertador, amigo, 'chamada')
    return c.json({ bilhete, resposta: naTela(resposta.sessionDescription), ...agora })
  })

  /** A chamada em que a pessoa está com este aparelho, ou `null`. Também serve de sinal de vida. */
  const manter = async (eu: string, corpo: any, tela: boolean | null = null) =>
    UUID.test(corpo?.bilhete ?? '')
      ? ((await banco('manter_voz', {
          p_eu: eu,
          p_bilhete: corpo.bilhete,
          p_mudo: booleano(corpo.mudo),
          p_surdo: booleano(corpo.surdo),
          p_tela: tela
        })) as { sala: string; sessao: string; mudou: boolean } | null)
      : null

  /** Sinal de vida, a cada minuto, com o microfone e o fone. */
  app.put('/voz', async (c) => {
    const eu = (await c.get('conta')()).id
    const chamada = await manter(eu, await c.req.json().catch(() => null))
    if (!chamada) return recusar('fora')
    if (!(await podeGastar(estudio!))) return recusar('gasto')
    await faxina()
    return c.json(chamada.mudou ? await avisar(chamada.sala) : await banco('ver_sala', { p_sala: chamada.sala }))
  })

  app.delete('/voz', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const eu = (await c.get('conta')()).id
    const sala = UUID.test(corpo?.bilhete ?? '') && (await banco('sair_da_voz', { p_eu: eu, p_bilhete: corpo.bilhete }))
    if (sala) await Promise.all([avisar(sala), faxina()])
    return c.json({ ok: true })
  })

  /** Diz a quem ligou que a pessoa não vai atender. */
  app.post('/voz/recusar', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const eu = (await c.get('conta')()).id
    if (!UUID.test(corpo?.amigo ?? '') || !(await banco('sao_amigos', { p_eu: eu, p_com: corpo.amigo }))) return recusar('amigo')
    await campainha
      ?.tocar([
        { canal: canalDaPessoa(segredo, corpo.amigo), dados: { tipo: 'recusada', amigo: eu } },
        // Os outros aparelhos da pessoa param de tocar.
        { canal: canalDaPessoa(segredo, eu), dados: { tipo: 'recusei', amigo: corpo.amigo } }
      ])
      .catch((erro) => console.error('Campainha:', erro))
    return c.json({ ok: true })
  })

  /** Passa a receber a voz ou a tela de quem está na mesma sala. */
  app.post('/voz/ouvir', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const pedidas: any[] = Array.isArray(corpo?.faixas) ? corpo.faixas.slice(0, FAIXAS_POR_VEZ) : []
    if (pedidas.length === 0) return c.json({ erro: 'Pedido inválido.' }, 400)
    const eu = (await c.get('conta')()).id
    const chamada = await manter(eu, { bilhete: corpo.bilhete })
    if (!chamada) return recusar('fora')
    const sessoes = (await banco('sessoes_da_sala', { p_sala: chamada.sala })) as Record<string, string>
    const donos = new Map(Object.entries(sessoes).map(([pessoa, sessao]) => [sessao, pessoa]))
    const faixas = pedidas.flatMap(({ pessoa, faixa }): Faixa[] =>
      pessoa !== eu && Object.hasOwn(sessoes, String(pessoa)) && FAIXAS.includes(faixa)
        ? [{ location: 'remote', sessionId: sessoes[pessoa]!, trackName: faixa }]
        : []
    )
    if (faixas.length === 0) return c.json({ oferta: null, faixas: [] })
    const resposta = await estudio!.abrirFaixas(chamada.sessao, faixas)
    return c.json({
      oferta: naTela(resposta.sessionDescription),
      faixas: resposta.tracks.flatMap((t) => {
        const pessoa = donos.get(t.sessionId ?? '')
        return t.errorCode || t.mid === undefined || !pessoa ? [] : [{ mid: t.mid, pessoa, faixa: t.trackName }]
      })
    })
  })

  app.put('/voz/resposta', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const sdp = lerSdp(corpo?.sdp)
    if (!sdp) return c.json({ erro: 'Pedido inválido.' }, 400)
    const chamada = await manter((await c.get('conta')()).id, { bilhete: corpo.bilhete })
    if (!chamada) return recusar('fora')
    await estudio!.responder(chamada.sessao, { type: 'answer', sdp })
    return c.json({ ok: true })
  })

  /** Começa a transmitir a tela, com ou sem o som. */
  app.post('/voz/tela', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const sdp = lerSdp(corpo?.oferta)
    const { mid, midDoSom } = corpo ?? {}
    if (!sdp || !MID.test(mid) || (midDoSom != null && !MID.test(midDoSom))) return c.json({ erro: 'Pedido inválido.' }, 400)
    const eu = (await c.get('conta')()).id
    const chamada = await manter(eu, { bilhete: corpo.bilhete })
    if (!chamada) return recusar('fora')
    const resposta = await estudio!.abrirFaixas(
      chamada.sessao,
      [
        { location: 'local', mid, trackName: 'tela' },
        ...(midDoSom != null ? [{ location: 'local' as const, mid: midDoSom, trackName: 'som' }] : [])
      ],
      { type: 'offer', sdp }
    )
    if (!resposta.sessionDescription || resposta.tracks.some((t) => t.errorCode)) throw new Error('Cloudflare recusou a tela.')
    await manter(eu, { bilhete: corpo.bilhete }, true)
    return c.json({ resposta: naTela(resposta.sessionDescription), ...(await avisar(chamada.sala)) })
  })

  /** Fecha faixas: a própria tela, ou a de alguém que a pessoa parou de ver. */
  app.put('/voz/fechar', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const sdp = lerSdp(corpo?.oferta)
    const mids: unknown[] = Array.isArray(corpo?.mids) ? corpo.mids.slice(0, FAIXAS_POR_VEZ) : []
    if (!sdp || mids.length === 0 || !mids.every((m) => typeof m === 'string' && MID.test(m))) {
      return c.json({ erro: 'Pedido inválido.' }, 400)
    }
    const eu = (await c.get('conta')()).id
    const chamada = await manter(eu, { bilhete: corpo.bilhete }, corpo.tela === true ? false : null)
    if (!chamada) return recusar('fora')
    const resposta = await estudio!.fecharFaixas(chamada.sessao, mids as string[], { type: 'offer', sdp })
    if (chamada.mudou) await avisar(chamada.sala)
    return c.json({ resposta: naTela(resposta.sessionDescription) })
  })

  return { rotas: app, faxina, disponivel: estudio !== null }
}
