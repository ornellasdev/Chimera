import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import { limpar, UUID, type Variaveis } from './contas.ts'
import { canalDaPessoa, type Aviso, type Campainha } from './conversas.ts'
import { canalDoServidor } from './servidores.ts'
import type { Faxina } from './voz.ts'

const PLANOS = ['lite', 'plus', 'pro']
const VERIFICACOES = ['criador', 'personalidade', 'staff']
const DIAS_MAXIMO = 3650

const SEM_PESSOA = 'Essa conta não existe mais, ou é a sua.'
const SEM_SERVIDOR = 'Esse servidor não existe mais.'
const OUTRO_NOME = 'O nome mudou, ou isso não existe mais. Feche, confira a lista e tente de novo.'

/**
 * O que só quem administra a plataforma faz. As rotas ficam em `/admin`, e o papel é lido no banco a cada pedido,
 * sem confiar no aplicativo nem na sessão. Nenhuma delas mostra mensagens.
 */
export function rotasDeAdministracao(banco: Banco, segredo: string, campainha: Campainha | null, faxina: Faxina) {
  const app = new Hono<{ Variables: Variaveis }>()

  const tocar = (...avisos: Aviso[]) =>
    campainha?.tocar(avisos).catch((erro) => console.error('Campainha:', erro))
  /** Faz os aplicativos da pessoa falarem com o servidor na hora, que é quando descobrem o que mudou. */
  const chamar = (pessoa: string) => tocar({ canal: canalDaPessoa(segredo, pessoa), dados: { tipo: 'servidores' } })
  const mudou = (servidor: string, giro: number) =>
    tocar({ canal: canalDoServidor(segredo, servidor, giro), dados: { servidor, tipo: 'servidor' } })

  app.use('/admin/*', async (c, next) => {
    if (!(await c.get('conta')()).administra) return c.json({ erro: 'Só quem administra o Kymera pode fazer isso.' }, 403)
    await next()
  })

  app.get('/admin/resumo', async (c) => c.json(await banco('admin_resumo', {})))

  app.get('/admin/pessoas', async (c) =>
    c.json(await banco('admin_pessoas', { p_busca: limpar(c.req.query('busca'), 40), p_com_selo: c.req.query('selo') === '1' }))
  )

  app.use('/admin/pessoas/:pessoa/*', async (c, next) => {
    if (!UUID.test(c.req.param('pessoa'))) return c.json({ erro: SEM_PESSOA }, 404)
    await next()
  })

  /** Sem `plano`, tira a assinatura. Sem `dias`, ela não vence. */
  app.put('/admin/pessoas/:pessoa/assinatura', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const { plano, dias } = corpo ?? {}
    const prazoValido = dias === null || (Number.isInteger(dias) && dias >= 1 && dias <= DIAS_MAXIMO)
    if (plano !== null && (!PLANOS.includes(plano) || !prazoValido)) return c.json({ erro: 'Assinatura inválida.' }, 400)
    const pessoa = c.req.param('pessoa')
    const mudada = await banco('admin_assinar', { p_pessoa: pessoa, p_plano: plano, p_dias: plano === null ? null : dias })
    return mudada ? c.json({ ok: true }) : c.json({ erro: SEM_PESSOA }, 404)
  })

  /** O selo confirma o nome que a administração viu. Sem `verificacao`, ele sai. */
  app.put('/admin/pessoas/:pessoa/selo', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const { nome, verificacao } = corpo ?? {}
    if (typeof nome !== 'string' || (verificacao !== null && !VERIFICACOES.includes(verificacao))) {
      return c.json({ erro: 'Selo inválido.' }, 400)
    }
    const mudado = await banco('admin_verificar', { p_pessoa: c.req.param('pessoa'), p_nome: nome, p_verificacao: verificacao })
    return mudado ? c.json({ ok: true }) : c.json({ erro: OUTRO_NOME }, 409)
  })

  app.put('/admin/pessoas/:pessoa/suspensao', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    if (typeof corpo?.suspensa !== 'boolean') return c.json({ erro: 'Pedido inválido.' }, 400)
    const pessoa = c.req.param('pessoa')
    if (!(await banco('admin_suspender', { p_pessoa: pessoa, p_suspensa: corpo.suspensa }))) {
      return c.json({ erro: SEM_PESSOA }, 404)
    }
    if (corpo.suspensa) await Promise.all([chamar(pessoa), faxina()])
    return c.json({ ok: true })
  })

  /** Apaga a conta de outra pessoa, como ela mesma faria. Quem administra não apaga a própria. */
  app.delete('/admin/pessoas/:pessoa', async (c) => {
    const pessoa = c.req.param('pessoa')
    if (!UUID.test(pessoa) || pessoa.toLowerCase() === (await c.get('conta')()).id) return c.json({ erro: SEM_PESSOA }, 404)
    await banco('apagar_pessoa', { p_eu: pessoa })
    await Promise.all([chamar(pessoa), faxina()])
    return c.json({ ok: true })
  })

  app.get('/admin/servidores', async (c) =>
    c.json(await banco('admin_servidores', { p_busca: limpar(c.req.query('busca'), 40), p_com_selo: c.req.query('selo') === '1' }))
  )

  // Nos servidores, a administração age em nome do dono, com as mesmas regras que valem para ele.
  const abrir = async (servidor: string): Promise<{ dono: string; giro: number } | null> =>
    UUID.test(servidor) ? banco('admin_servidor', { p_servidor: servidor }) : null

  app.delete('/admin/servidores/:servidor', async (c) => {
    const servidor = c.req.param('servidor')
    const aberto = await abrir(servidor)
    if (!aberto) return c.json({ erro: SEM_SERVIDOR }, 404)
    await banco('apagar_servidor', { p_eu: aberto.dono, p_servidor: servidor })
    await Promise.all([mudou(servidor, aberto.giro), faxina()])
    return c.json({ ok: true })
  })

  app.put('/admin/servidores/:servidor/selo', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    if (typeof corpo?.nome !== 'string' || typeof corpo.oficial !== 'boolean') return c.json({ erro: 'Selo inválido.' }, 400)
    const servidor = c.req.param('servidor')
    const aberto = await abrir(servidor)
    if (!aberto) return c.json({ erro: SEM_SERVIDOR }, 404)
    const mudado = await banco('admin_oficializar', { p_servidor: servidor, p_nome: corpo.nome, p_oficial: corpo.oficial })
    if (!mudado) return c.json({ erro: OUTRO_NOME }, 409)
    await mudou(servidor, aberto.giro)
    return c.json({ ok: true })
  })

  app.get('/admin/servidores/:servidor/membros', async (c) => {
    const servidor = c.req.param('servidor')
    const aberto = await abrir(servidor)
    if (!aberto) return c.json({ erro: SEM_SERVIDOR }, 404)
    return c.json({ membros: await banco('listar_membros', { p_eu: aberto.dono, p_servidor: servidor }) })
  })

  /** Passa o servidor para outra pessoa que já está nele. O dono antigo vira moderador. */
  app.put('/admin/servidores/:servidor/dono', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const servidor = c.req.param('servidor')
    const aberto = await abrir(servidor)
    if (!aberto) return c.json({ erro: SEM_SERVIDOR }, 404)
    const pedido = { p_eu: aberto.dono, p_servidor: servidor, p_pessoa: corpo?.pessoa, p_papel: 'dono' }
    if (!UUID.test(corpo?.pessoa ?? '') || !(await banco('mudar_papel', pedido))) {
      return c.json({ erro: 'Escolha outra pessoa que esteja no servidor.' }, 400)
    }
    await mudou(servidor, aberto.giro)
    return c.json({ ok: true })
  })

  app.delete('/admin/servidores/:servidor/membros/:pessoa', async (c) => {
    const { servidor, pessoa } = c.req.param()
    const aberto = await abrir(servidor)
    if (!aberto) return c.json({ erro: SEM_SERVIDOR }, 404)
    const pedido = { p_eu: aberto.dono, p_servidor: servidor, p_pessoa: pessoa }
    const { recusa } = UUID.test(pessoa) ? await banco('remover_membro', pedido) : { recusa: 'sumiu' }
    if (recusa === 'dono') return c.json({ erro: 'Passe o servidor para outra pessoa antes de remover o dono.' }, 400)
    if (recusa) return c.json({ erro: 'Essa pessoa não está mais no servidor.' }, 404)
    await Promise.all([mudou(servidor, aberto.giro), faxina()])
    return c.json({ ok: true })
  })

  return app
}
