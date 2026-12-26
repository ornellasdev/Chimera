import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import { criarCifra } from './cifra.ts'
import type { Variaveis } from './contas.ts'

/**
 * A conta do RetroAchievements que a pessoa ligou, para os outros aparelhos dela. As conquistas continuam indo
 * do site direto ao aplicativo.
 */
export function rotasDoRetro(banco: Banco, segredo: string) {
  // Sem o dono na cifra, a ligação continua valendo depois de juntar contas.
  const cifra = criarCifra(segredo, 'retro')
  const app = new Hono<{ Variables: Variaveis }>()

  app.get('/retro', async (c) => {
    const cifrada: string | null = await banco('ver_retro', { p_eu: (await c.get('conta')()).id })
    if (!cifrada) return c.json({ ligacao: null })
    const aberta = cifra.abrir(cifrada)
    // Não é o mesmo que desligada: o aplicativo que ainda tem a chave a manda de novo.
    if (!aberta) return c.json({ erro: 'Ligue o RetroAchievements de novo.' }, 409)
    return c.json({ ligacao: JSON.parse(aberta) })
  })

  app.put('/retro', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const usuario = corpo?.usuario
    const chave = corpo?.chave
    if (typeof usuario !== 'string' || !/^\w{1,64}$/.test(usuario) || typeof chave !== 'string' || !/^[\w-]{1,128}$/.test(chave)) {
      return c.json({ erro: 'Conta do RetroAchievements inválida.' }, 400)
    }
    const { id } = await c.get('conta')()
    await banco('guardar_retro', { p_eu: id, p_cifrada: cifra.fechar(JSON.stringify({ usuario, chave })) })
    return c.json({ ok: true })
  })

  app.delete('/retro', async (c) => {
    await banco('guardar_retro', { p_eu: (await c.get('conta')()).id, p_cifrada: null })
    return c.json({ ok: true })
  })

  return app
}
