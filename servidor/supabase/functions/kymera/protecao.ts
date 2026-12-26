import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import { limparTexto, UUID, type Variaveis } from './contas.ts'
import { canalDaPessoa, NUMERO, type Campainha } from './conversas.ts'
import type { Album } from './imagens.ts'
import type { Faxina } from './voz.ts'

const LETRAS = 1000
/** O que dá para denunciar, e como cada coisa é numerada. */
const TIPOS: Record<string, RegExp> = { conversa: NUMERO, canal: NUMERO, analise: NUMERO, pessoa: UUID, servidor: UUID }
const MOTIVOS = ['assedio', 'odio', 'menor', 'intima', 'crime', 'sexual', 'autoral', 'golpe', 'falsa', 'idade', 'outro']

const RECUSAS: Record<string, string> = {
  sumiu: 'Isso não existe mais, ou você não tem mais acesso.',
  propria: 'Isso é seu. Você mesmo pode apagar.',
  limite: 'Você já fez 20 denúncias hoje, que é o limite. Tente de novo amanhã.'
}

/** Bloqueios e denúncias de quem está na sessão. */
export function rotasDeProtecao(banco: Banco, segredo: string, campainha: Campainha | null, faxina: Faxina, album: Album) {
  const app = new Hono<{ Variables: Variaveis }>()

  app.get('/bloqueios', async (c) => c.json({ bloqueios: await banco('listar_bloqueios', { p_eu: (await c.get('conta')()).id }) }))

  /** A outra pessoa não é avisada. Para ela, é como se a amizade tivesse acabado. */
  app.put('/bloqueios/:id', async (c) => {
    const eu = (await c.get('conta')()).id
    const id = c.req.param('id')
    const recusa = UUID.test(id) ? await banco('bloquear', { p_eu: eu, p_id: id }) : 'sumiu'
    if (recusa) {
      return c.json({ erro: recusa === 'limite' ? 'Você chegou ao limite de 1.000 pessoas bloqueadas.' : 'Essa conta não existe mais, ou é a sua.' }, 400)
    }
    const canais = [eu, id.toLowerCase()].map((p) => canalDaPessoa(segredo, p))
    await Promise.all([
      // Uma ligação entre os dois acaba agora.
      faxina(),
      campainha
        ?.tocar(canais.flatMap((canal) => ['conversas', 'amigos'].map((tipo) => ({ canal, dados: { tipo } }))))
        .catch((erro) => console.error('Campainha:', erro))
    ])
    return c.json({ ok: true })
  })

  app.delete('/bloqueios/:id', async (c) => {
    const id = c.req.param('id')
    if (UUID.test(id)) await banco('desbloquear', { p_eu: (await c.get('conta')()).id, p_id: id })
    return c.json({ ok: true })
  })

  app.get('/denuncias', async (c) => c.json({ denuncias: await banco('minhas_denuncias', { p_eu: (await c.get('conta')()).id }) }))

  app.post('/denuncias', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const { tipo, motivo } = corpo ?? {}
    const alvo = String(corpo?.alvo ?? '')
    const texto = limparTexto(corpo?.texto, LETRAS)
    if (!Object.hasOwn(TIPOS, tipo) || !TIPOS[tipo]!.test(alvo) || !MOTIVOS.includes(motivo)) {
      return c.json({ erro: 'Denúncia inválida.' }, 400)
    }
    if (motivo === 'outro' && !texto) return c.json({ erro: 'Conte o que aconteceu.' }, 400)
    const { id, imagens, recusa } = await banco('denunciar', {
      p_eu: (await c.get('conta')()).id,
      p_tipo: tipo,
      p_alvo: alvo,
      p_motivo: motivo,
      p_texto: texto
    })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    // Se falhar, o servidor tenta de novo quando a administração abrir a denúncia.
    await album.copiar(imagens).catch((erro) => console.error('Copiar imagens:', erro))
    return c.json({ id })
  })

  app.put('/denuncias/vistas', async (c) => {
    await banco('denuncias_vistas', { p_eu: (await c.get('conta')()).id })
    return c.json({ ok: true })
  })

  app.post('/denuncias/:id/contestacao', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const texto = limparTexto(corpo?.texto, LETRAS)
    const id = c.req.param('id')
    if (!texto) return c.json({ erro: 'Conte por que a decisão deve mudar.' }, 400)
    const feita = UUID.test(id) && (await banco('contestar', { p_eu: (await c.get('conta')()).id, p_id: id, p_texto: texto }))
    return feita ? c.json({ ok: true }) : c.json({ erro: 'Essa decisão não pode mais ser contestada.' }, 409)
  })

  return app
}
