import { randomInt } from 'node:crypto'
import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import type { PerfilSteam } from './steam.ts'

/** Sem letras e números que se confundem. */
const LETRAS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const ESTADOS = ['online', 'ausente', 'invisivel']
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i

const RECUSAS: Record<string, string> = {
  desconhecido: 'Ninguém tem esse código. Confira com a pessoa.',
  proprio: 'Esse código é o seu.',
  amigos: 'Vocês já são amigos.',
  limite: 'Você chegou ao limite de 500 amigos e pedidos.'
}

const sortearCodigo = () => Array.from({ length: 8 }, () => LETRAS[randomInt(LETRAS.length)]).join('')

/** Jogo aberto, como o aplicativo informou, ou `null` se não houver um válido. */
function lerJogo(jogo: any): { nome: string; appId: string | null } | null {
  if (typeof jogo?.nome !== 'string') return null
  const nome = [...jogo.nome.replace(/\p{C}/gu, '').trim()].slice(0, 120).join('')
  if (!nome) return null
  return { nome, appId: /^\d{1,10}$/.test(jogo.appId) ? String(jogo.appId) : null }
}

/** Rotas dos amigos. Todas valem para quem está na sessão. */
export function rotasDeAmigos(banco: Banco, perfil: (steamId: string) => Promise<PerfilSteam>) {
  const app = new Hono<{ Variables: { steamId: string } }>()

  const salvar = async (id: string) => {
    const { nome, avatar } = await perfil(id)
    await banco('salvar_pessoa', { p_eu: id, p_nome: nome, p_avatar: avatar, p_codigo: sortearCodigo() })
  }

  /** O aplicativo chama de tempos em tempos: diz como a pessoa está e recebe os amigos dela. */
  app.post('/presenca', async (c) => {
    const id = c.get('steamId')
    const corpo: any = await c.req.json().catch(() => null)
    if (!ESTADOS.includes(corpo?.estado)) return c.json({ erro: 'Situação inválida.' }, 400)
    const jogo = lerJogo(corpo.jogo)
    const marcar = () =>
      banco('marcar_presenca', {
        p_eu: id,
        p_estado: corpo.estado,
        p_jogo: jogo?.nome ?? null,
        p_jogo_steam: jogo?.appId ?? null
      })

    let lista = await marcar()
    if (!lista) {
      await salvar(id)
      lista = await marcar()
    } else if (lista.perfilVencido) {
      // Com a Steam fora do ar, os amigos veem o nome e a foto de antes.
      await salvar(id).catch((erro) => console.error('Perfil:', erro))
    }
    const { perfilVencido: _, ...amigos } = lista
    return c.json(amigos)
  })

  app.post('/amigos', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const codigo = String(corpo?.codigo ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
    const pedir = () => banco('pedir_amizade', { p_eu: c.get('steamId'), p_codigo: codigo })
    let resultado = await pedir()
    if (resultado === 'sem_cadastro') {
      await salvar(c.get('steamId'))
      resultado = await pedir()
    }
    const recusa = RECUSAS[resultado]
    return recusa ? c.json({ erro: recusa }, 400) : c.json({ resultado })
  })

  app.put('/amigos/:id', async (c) => {
    const id = c.req.param('id')
    const aceito = UUID.test(id) && (await banco('aceitar_amizade', { p_eu: c.get('steamId'), p_id: id }))
    return aceito ? c.json({ ok: true }) : c.json({ erro: 'Esse pedido não existe mais.' }, 404)
  })

  /** Recusa ou cancela um pedido, ou desfaz a amizade. A outra pessoa não é avisada. */
  app.delete('/amigos/:id', async (c) => {
    const id = c.req.param('id')
    if (UUID.test(id)) await banco('desfazer_amizade', { p_eu: c.get('steamId'), p_id: id })
    return c.json({ ok: true })
  })

  app.post('/codigo', async (c) => {
    await banco('trocar_codigo', { p_eu: c.get('steamId'), p_codigo: sortearCodigo() })
    return c.json({ ok: true })
  })

  /** Apaga tudo o que o banco guarda sobre a pessoa, junto com as amizades. */
  app.delete('/', async (c) => {
    await banco('apagar_pessoa', { p_eu: c.get('steamId') })
    return c.json({ ok: true })
  })

  return app
}
