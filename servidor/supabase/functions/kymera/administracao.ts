import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import { limpar, limparTexto, UUID, type Variaveis } from './contas.ts'
import { canalDaPessoa, type Aviso, type Campainha } from './conversas.ts'
import type { Album } from './imagens.ts'
import { canalDoServidor } from './servidores.ts'
import type { Faxina } from './voz.ts'

const PLANOS = ['lite', 'plus', 'pro']
const VERIFICACOES = ['criador', 'personalidade', 'parceiro', 'staff']
const SELOS_DE_SERVIDOR = ['comunidade', 'oficial']
const DIAS_MAXIMO = 3650

const SEM_PESSOA = 'Essa conta não existe mais, ou é a sua.'
const SEM_SERVIDOR = 'Esse servidor não existe mais.'
const LAUDO = 'Para banir por um crime, espere o laudo da investigação e diga qual é. Até lá, dá para suspender a conta.'
const SEM_DENUNCIA = 'Essa denúncia não existe mais.'
/** `suspender` tem prazo, e `banir` não. As duas só saem daqui, de uma pessoa que leu a denúncia. */
const DECISOES = ['manter', 'remover', 'suspender', 'banir']
const DIAS_DE_SUSPENSAO = 365
const RECUSAS_DA_DECISAO: Record<string, string> = {
  decidida: 'Essa denúncia já foi decidida. Atualize a lista.',
  laudo: LAUDO,
  conta: 'Não dá para suspender essa conta: ela não existe mais, ou é a sua.'
}
const OUTRO_NOME = 'O nome mudou, ou isso não existe mais. Feche, confira a lista e tente de novo.'

/**
 * O que só quem administra a plataforma faz. As rotas ficam em `/admin`, e o papel é lido no banco a cada pedido,
 * sem confiar no aplicativo nem na sessão. As mensagens só aparecem quando alguém as denuncia, uma a uma.
 */
export function rotasDeAdministracao(banco: Banco, segredo: string, campainha: Campainha | null, faxina: Faxina, album: Album) {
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
    if (!(await banco('admin_suspender', { p_pessoa: pessoa, p_suspensa: corpo.suspensa, p_motivo: limparTexto(corpo.motivo, 1000) || null }))) {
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
    const { nome, selo } = corpo ?? {}
    if (typeof nome !== 'string' || (selo !== null && !SELOS_DE_SERVIDOR.includes(selo))) return c.json({ erro: 'Selo inválido.' }, 400)
    const servidor = c.req.param('servidor')
    const aberto = await abrir(servidor)
    if (!aberto) return c.json({ erro: SEM_SERVIDOR }, 404)
    const mudado = await banco('admin_selar_servidor', { p_servidor: servidor, p_nome: nome, p_selo: selo })
    if (!mudado) return c.json({ erro: OUTRO_NOME }, 409)
    await mudou(servidor, aberto.giro)
    return c.json({ ok: true })
  })

  app.get('/admin/servidores/:servidor/membros', async (c) => {
    const servidor = c.req.param('servidor')
    const aberto = await abrir(servidor)
    if (!aberto) return c.json({ erro: SEM_SERVIDOR }, 404)
    const membros: any[] | null = await banco('listar_membros', { p_eu: aberto.dono, p_servidor: servidor })
    if (!membros) return c.json({ erro: SEM_SERVIDOR }, 404)
    // Quem o dono bloqueou é assunto dele.
    return c.json({ membros: membros.map(({ bloqueada: _, ...m }) => m) })
  })

  /** Passa o servidor para outra pessoa que já está nele. O dono antigo vira moderador. */
  app.put('/admin/servidores/:servidor/dono', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const servidor = c.req.param('servidor')
    const aberto = await abrir(servidor)
    if (!aberto) return c.json({ erro: SEM_SERVIDOR }, 404)
    const pedido = { p_eu: aberto.dono, p_servidor: servidor, p_pessoa: corpo?.pessoa, p_papel: 'dono' }
    if (typeof corpo?.pessoa !== 'string' || !UUID.test(corpo.pessoa) || !(await banco('mudar_papel', pedido))) {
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

  app.get('/admin/denuncias', async (c) => {
    // É aqui que as cópias vencidas saem, mesmo que ninguém apague nada no aplicativo.
    await album.faxina()
    return c.json(await banco('admin_denuncias', { p_abertas: c.req.query('decididas') !== '1' }))
  })

  const abrirDenuncia = async (id: string) => (UUID.test(id) ? await banco('admin_denuncia', { p_id: id }) : null)
  /** As que não deram certo na hora da denúncia. */
  const copiarOQueFalta = (denuncia: any) =>
    album.copiar(denuncia.imagens.filter((i: any) => !i.copiada).map((i: any) => i.id))

  app.get('/admin/denuncias/:id', async (c) => {
    const id = c.req.param('id')
    const denuncia = await abrirDenuncia(id)
    if (!denuncia) return c.json({ erro: SEM_DENUNCIA }, 404)
    await copiarOQueFalta(denuncia).catch((erro) => console.error('Copiar imagens:', erro))
    const links = await album.assinarCopias(denuncia.imagens.map((i: any) => i.id)).catch((erro) => {
      console.error('Assinar cópias:', erro)
      return new Map<string, string>()
    })
    const imagens = denuncia.imagens.map(({ copiada: _, ...i }: any) => ({ ...i, endereco: links.get(i.id) ?? null }))
    return c.json({ denuncia: { ...denuncia, imagens } })
  })

  app.put('/admin/denuncias/:id/decisao', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const explicacao = limparTexto(corpo?.explicacao, 1000)
    if (!DECISOES.includes(corpo?.decisao)) return c.json({ erro: 'Decisão inválida.' }, 400)
    const suspende = corpo.decisao === 'suspender'
    if (suspende && !(Number.isInteger(corpo.dias) && corpo.dias >= 1 && corpo.dias <= DIAS_DE_SUSPENSAO)) {
      return c.json({ erro: `A suspensão dura de 1 a ${DIAS_DE_SUSPENSAO} dias.` }, 400)
    }
    const laudo = limparTexto(corpo.laudo, 1000) || null
    if (corpo.decisao === 'banir' && corpo.crime === true && !laudo) return c.json({ erro: LAUDO }, 400)
    if (!explicacao) return c.json({ erro: 'Escreva o motivo da decisão.' }, 400)
    const id = c.req.param('id')
    const denuncia = await abrirDenuncia(id)
    if (!denuncia) return c.json({ erro: SEM_DENUNCIA }, 404)
    try {
      // Remover a mensagem apaga os arquivos dela, então a cópia vem antes.
      await copiarOQueFalta(denuncia)
    } catch (erro) {
      console.error('Copiar imagens:', erro)
      return c.json({ erro: 'Não deu para guardar a cópia das imagens agora. Tente de novo.' }, 502)
    }
    const resultado = await banco('admin_decidir', { p_id: id, p_decisao: corpo.decisao, p_explicacao: explicacao, p_dias: suspende ? corpo.dias : null, p_laudo: laudo })
    if (resultado.recusa) return c.json({ erro: RECUSAS_DA_DECISAO[resultado.recusa] }, resultado.recusa === 'laudo' ? 400 : 409)
    const { pessoas = [], canal, servidor, giro, suspensa } = resultado
    await Promise.all([
      ...pessoas.filter(Boolean).map((p: string) => tocar({ canal: canalDaPessoa(segredo, p), dados: { tipo: 'conversas' } })),
      servidor && tocar({ canal: canalDoServidor(segredo, servidor, giro), dados: { servidor, ...(canal ? { tipo: 'apagada', canal } : { tipo: 'servidor' }) } }),
      suspensa && chamar(suspensa),
      faxina(),
      album.faxina()
    ])
    return c.json({ ok: true })
  })

  return app
}
