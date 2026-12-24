import { createHmac } from 'node:crypto'
import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import type { Variaveis } from './contas.ts'
import { acordarPessoa, type Despertador } from './despertador.ts'

export const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i
/** Número que o Firebase dá a cada instalação do aplicativo. */
const FID = /^[\w:-]{10,200}$/
export const NUMERO = /^[1-9]\d{0,15}$/
export const TEXTO_MAXIMO = 2000
/** Um emoji inteiro, com o tom de pele ou as pessoas que ele juntar. */
const EMOJI = new RegExp('^\\p{RGI_Emoji}$', 'v')
const ESPERA_MS = 5_000

export const RECUSAS_DAS_REACOES = {
  mensagem: 'Essa mensagem não existe mais.',
  muitas_reacoes: 'Essa mensagem já tem 20 emojis diferentes, que é o limite.'
}
const RECUSAS: Record<string, string> = {
  ...RECUSAS_DAS_REACOES,
  amigos: 'Vocês não são mais amigos, então não dá para enviar mensagens.',
  limite: 'Você enviou mensagens demais. Espere um minuto.'
}

export interface Aviso {
  canal: string
  /** Só diz o que buscar. Nunca leva o texto de uma mensagem. */
  dados: Record<string, unknown>
}

/** Diz aos aplicativos abertos que há algo novo. O conteúdo eles buscam no servidor, com a sessão. */
export interface Campainha {
  /** Endereço e chave pública do Supabase Realtime, que os aplicativos escutam. */
  endereco: string
  chave: string
  tocar(avisos: Aviso[]): Promise<void>
}

export function criarCampainha(
  { endereco, chave, segredo }: { endereco: string; chave: string; segredo: string },
  buscar: typeof fetch = fetch
): Campainha {
  return {
    endereco: `${endereco.replace(/^http/, 'ws')}/realtime/v1/websocket`,
    chave,
    async tocar(avisos) {
      const resposta = await buscar(`${endereco}/realtime/v1/api/broadcast`, {
        method: 'POST',
        headers: { apikey: segredo, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: avisos.map(({ canal, dados }) => ({ topic: canal, event: 'novidade', payload: dados })) }),
        signal: AbortSignal.timeout(ESPERA_MS)
      })
      if (!resposta.ok) throw new Error(`Realtime: resposta ${resposta.status}`)
    }
  }
}

/** Ninguém descobre o canal de outra pessoa sem o segredo do servidor. */
export const canalDaPessoa = (segredo: string, pessoa: string) =>
  createHmac('sha256', segredo).update(`canal:${pessoa}`).digest('base64url')

/** Texto com quebras de linha, sem os outros caracteres invisíveis de controle. */
export function lerTexto(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  const texto = valor.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]/gu, '').trim()
  return texto && [...texto].length <= TEXTO_MAXIMO ? texto : null
}

/** Um emoji só, posto ou tirado. */
export function lerReacao(corpo: any): { p_emoji: string; p_por: boolean } | null {
  const { emoji, por } = corpo ?? {}
  return typeof emoji === 'string' && emoji.length <= 20 && EMOJI.test(emoji) ? { p_emoji: emoji, p_por: por === true } : null
}

/** Conversas com amigos. Todas as rotas valem para quem está na sessão. */
export function rotasDeConversas(banco: Banco, segredo: string, campainha: Campainha | null, despertador: Despertador | null) {
  const app = new Hono<{ Variables: Variaveis }>()

  const canal = (pessoa: string) => canalDaPessoa(segredo, pessoa)
  const avisar = (...pessoas: string[]) =>
    // Sem o aviso, a mensagem aparece na próxima busca do aplicativo.
    campainha?.tocar(pessoas.map((p) => ({ canal: canal(p), dados: { tipo: 'conversas' } }))).catch((erro) => console.error('Campainha:', erro))

  /**
   * Onde o aplicativo escuta que há novidade, ou `null` se o servidor não tiver como avisar. O celular
   * também recebe os dados públicos do Firebase.
   */
  app.get('/canal', async (c) => {
    const firebase = despertador?.aplicativo ?? null
    if (!campainha) return c.json({ canal: null, firebase })
    const { endereco, chave } = campainha
    return c.json({ canal: { endereco, chave, nome: canal((await c.get('conta')()).id) }, firebase })
  })

  app.put('/aparelho', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    if (typeof corpo?.fid !== 'string' || !FID.test(corpo.fid)) return c.json({ erro: 'Aparelho inválido.' }, 400)
    await banco('registrar_aparelho', { p_eu: (await c.get('conta')()).id, p_fid: corpo.fid })
    return c.json({ ok: true })
  })

  app.get('/conversas', async (c) =>
    c.json({ conversas: await banco('listar_conversas', { p_eu: (await c.get('conta')()).id }) })
  )

  app.use('/conversas/:amigo/*', async (c, next) => {
    if (!UUID.test(c.req.param('amigo'))) return c.json({ erro: RECUSAS.amigos }, 404)
    await next()
  })

  app.get('/conversas/:amigo', async (c) => {
    const antes = c.req.query('antes') ?? ''
    const conversa = await banco('ler_conversa', {
      p_eu: (await c.get('conta')()).id,
      p_com: c.req.param('amigo'),
      p_antes: NUMERO.test(antes) ? antes : null
    })
    return conversa ? c.json(conversa) : c.json({ erro: RECUSAS.amigos }, 404)
  })

  app.post('/conversas/:amigo', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const texto = lerTexto(corpo?.texto)
    if (!texto || !UUID.test(corpo.chave)) {
      return c.json({ erro: `A mensagem precisa ter de 1 a ${TEXTO_MAXIMO} letras.` }, 400)
    }
    const eu = (await c.get('conta')()).id
    const amigo = c.req.param('amigo')
    const { id, recusa } = await banco('enviar_mensagem', { p_eu: eu, p_para: amigo, p_texto: texto, p_chave: corpo.chave })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    // A própria pessoa também, por causa dos outros aparelhos dela.
    await Promise.all([avisar(eu, amigo), acordarPessoa(banco, despertador, amigo, 'mensagem')])
    return c.json({ id })
  })

  app.put('/conversas/:amigo/lida', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    if (!Number.isSafeInteger(corpo?.ate)) return c.json({ erro: 'Mensagem inválida.' }, 400)
    const eu = (await c.get('conta')()).id
    await banco('marcar_lida', { p_eu: eu, p_com: c.req.param('amigo'), p_ate: corpo.ate })
    await avisar(eu)
    return c.json({ ok: true })
  })

  app.put('/mensagens/:id/reacao', async (c) => {
    const reacao = lerReacao(await c.req.json().catch(() => null))
    const id = c.req.param('id')
    if (!reacao || !NUMERO.test(id)) return c.json({ erro: 'Pedido inválido.' }, 400)
    const eu = (await c.get('conta')()).id
    const { amigo, recusa } = await banco('reagir_na_conversa', { p_eu: eu, p_id: id, ...reacao })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    await avisar(eu, amigo)
    return c.json({ ok: true })
  })

  /** Apaga para os dois. */
  app.delete('/mensagens/:id', async (c) => {
    const eu = (await c.get('conta')()).id
    const id = c.req.param('id')
    const amigo = NUMERO.test(id) && (await banco('apagar_mensagem', { p_eu: eu, p_id: id }))
    if (amigo) await avisar(eu, amigo)
    return c.json({ ok: true })
  })

  return app
}
