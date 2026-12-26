import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import { limpar, UUID, type Variaveis } from './contas.ts'

const PARTES = ['nivel', 'horas', 'jogos', 'jogados', 'conquistas']
const JOGADOS = 6
const NA_VITRINE = 3
/** O número do jogo e o arquivo na Steam, ou o caminho no RetroAchievements. O endereço é o aplicativo que monta. */
const ICONE = /^(\d{1,10}\/[\w-]{1,80}\.(jpg|png)|Badge\/\w{1,20}\.png)$/

const contagem = (valor: unknown): valor is number => Number.isInteger(valor) && (valor as number) >= 0 && (valor as number) < 1e10
const appId = (valor: unknown) => (typeof valor === 'string' && /^\d{1,10}$/.test(valor) ? valor : null)

/** Só os campos conhecidos, ou `null` se faltar algum. */
function lerResumo(r: any) {
  const numeros = [r?.nivel?.numero, r?.nivel?.feito, r?.nivel?.meta, r?.horas, r?.jogos, r?.conquistas?.feitas, r?.conquistas?.platinas]
  if (!numeros.every(contagem) || !Array.isArray(r.jogados) || !Array.isArray(r.vitrine)) return null
  const jogados = r.jogados.slice(0, JOGADOS).map((j: any) => ({ nome: limpar(j?.nome, 120), appId: appId(j?.appId), segundos: j?.segundos }))
  const vitrine = r.vitrine.slice(0, NA_VITRINE).map((c: any) => ({
    nome: limpar(c?.nome, 160),
    jogo: limpar(c?.jogo, 120),
    icone: typeof c?.icone === 'string' && ICONE.test(c.icone) ? c.icone : null,
    raridade: typeof c?.raridade === 'number' && c.raridade >= 0 && c.raridade <= 100 ? c.raridade : null
  }))
  if (!jogados.every((j: any) => j.nome && contagem(j.segundos)) || !vitrine.every((c: any) => c.nome && c.jogo)) return null
  const { nivel, horas, jogos, conquistas } = r
  return {
    nivel: { numero: nivel.numero, feito: nivel.feito, meta: nivel.meta },
    horas,
    jogos,
    conquistas: { feitas: conquistas.feitas, platinas: conquistas.platinas },
    jogados,
    vitrine
  }
}

/** O perfil completo que os amigos veem, e o que cada pessoa esconde dele. */
export function rotasDoResumo(banco: Banco) {
  const app = new Hono<{ Variables: Variaveis }>()

  app.get('/resumo', async (c) => {
    return c.json({ escondidas: (await banco('ver_escondidas', { p_eu: (await c.get('conta')()).id })) ?? [] })
  })

  app.put('/resumo', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const resumo = lerResumo(corpo?.resumo)
    if (!resumo) return c.json({ erro: 'Resumo do perfil inválido.' }, 400)
    await banco('guardar_resumo', { p_eu: (await c.get('conta')()).id, p_resumo: resumo, p_do_celular: corpo.celular === true })
    return c.json({ ok: true })
  })

  app.put('/resumo/escondidas', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const pedidas: unknown = corpo?.escondidas
    if (!Array.isArray(pedidas) || !pedidas.every((p) => PARTES.includes(p))) return c.json({ erro: 'Parte do perfil desconhecida.' }, 400)
    await banco('esconder_do_perfil', { p_eu: (await c.get('conta')()).id, p_escondidas: PARTES.filter((p) => pedidas.includes(p)) })
    return c.json({ ok: true })
  })

  app.get('/amigos/:id/perfil', async (c) => {
    const id = c.req.param('id')
    const eu = (await c.get('conta')()).id
    const perfil = UUID.test(id) ? await banco('ver_perfil_do_amigo', { p_eu: eu, p_amigo: id }) : null
    if (!perfil) return c.json({ erro: 'Esse perfil só aparece para amigos.' }, 404)
    return c.json(perfil)
  })

  return app
}
