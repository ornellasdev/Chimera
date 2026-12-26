import { createHmac } from 'node:crypto'
import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import { limpar, sortearCodigo, type Variaveis } from './contas.ts'
import { canalDaPessoa, IMAGEM_PERDIDA, lerMensagem, lerReacao, NUMERO, RECUSAS_DAS_REACOES, UUID, type Aviso, type Campainha } from './conversas.ts'
import type { Album } from './imagens.ts'
import type { Faxina } from './voz.ts'

const NOME_MAXIMO = 40
const BUSCA_MAXIMA = 100
const PALAVRA = /^[a-z]{1,20}$/
const PAPEIS = ['dono', 'moderador', 'membro']
/** Uma hora, um dia e uma semana. */
const HORAS_DOS_LINKS = [1, 24, 168]

const RECUSAS: Record<string, string> = {
  convite: 'Esse convite não existe, venceu ou foi cancelado. Peça outro.',
  lotado: 'Esse servidor já tem 250 pessoas, que é o limite.',
  muitos_servidores: 'Você já está em 50 servidores, que é o limite.',
  muitos_canais: 'O servidor já tem 30 canais, que é o limite.',
  permissao: 'Você não tem permissão para fazer isso.',
  sumiu: 'Essa pessoa não está mais no servidor.',
  dono: 'O dono precisa passar o servidor para outra pessoa antes de sair.',
  amigo: 'Só dá para convidar os seus amigos.',
  ja_esta: 'Essa pessoa já está no servidor.',
  muitos_links: 'O servidor já tem 50 convites valendo, que é o limite. Cancele algum.',
  canal: 'Esse canal não existe mais.',
  limite: 'Você enviou mensagens demais. Espere um minuto.',
  muitas_fixadas: 'O canal já tem 50 mensagens fixadas, que é o limite. Solte alguma.',
  imagem: IMAGEM_PERDIDA,
  ...RECUSAS_DAS_REACOES
}
const SEM_ACESSO = 'Esse servidor não existe mais, ou você não está nele.'

/** O que mudou, para cada aplicativo decidir o que buscar. O texto das mensagens nunca vai no aviso. */
type Novidade =
  | { tipo: 'mensagem'; canal: number; id: number; de: string }
  | { tipo: 'apagada'; canal: number }
  /** Uma reação, ou uma mensagem fixada. */
  | { tipo: 'mudou'; canal: number }
  | { tipo: 'servidor' }

/** Um canal por servidor, para um aviso chegar a todos os membros de uma vez. */
export const canalDoServidor = (segredo: string, servidor: string, giro: number) =>
  createHmac('sha256', segredo).update(`servidor:${servidor.toLowerCase()}:${giro}`).digest('base64url')

/** Servidores com canais. Todas as rotas valem para quem está na sessão. */
export function rotasDeServidores({ banco, segredo, campainha, voz, album }: {
  banco: Banco
  segredo: string
  campainha: Campainha | null
  voz: { faxina: Faxina; disponivel: boolean }
  album: Album
}) {
  const app = new Hono<{ Variables: Variaveis }>()

  const canal = (servidor: string, giro: number) => canalDoServidor(segredo, servidor, giro)
  const tocar = (...avisos: Aviso[]) =>
    // Sem o aviso, a novidade aparece na próxima busca do aplicativo.
    campainha?.tocar(avisos).catch((erro) => console.error('Campainha:', erro))
  const avisar = (servidor: string, giro: number, dados: Novidade) =>
    tocar({ canal: canal(servidor, giro), dados: { servidor, ...dados } })
  const avisarPessoa = (...pessoas: string[]) =>
    tocar(...pessoas.map((p) => ({ canal: canalDaPessoa(segredo, p), dados: { tipo: 'servidores' } })))

  const listar = async (eu: string): Promise<{ id: string; giro: number; papel: string }[]> =>
    banco('listar_servidores', { p_eu: eu })
  /** Diz a todos que o nome, os canais ou as pessoas do servidor mudaram. */
  const mudou = async (eu: string, servidor: string) => {
    const giro = (await listar(eu)).find((s) => s.id === servidor.toLowerCase())?.giro
    if (giro !== undefined) await avisar(servidor, giro, { tipo: 'servidor' })
  }

  const lerServidor = (corpo: any) => {
    const nome = limpar(corpo?.nome, NOME_MAXIMO)
    const valido = nome && typeof corpo.simbolo === 'string' && PALAVRA.test(corpo.simbolo) && typeof corpo.cor === 'string' && PALAVRA.test(corpo.cor)
    return valido ? { p_nome: nome, p_simbolo: corpo.simbolo as string, p_cor: corpo.cor as string } : null
  }

  app.get('/servidores', async (c) => {
    const eu = (await c.get('conta')()).id
    // Todo aplicativo aberto passa por aqui, então ninguém fica preso em uma sala.
    await voz.faxina()
    const [lista, chamadas, bloqueios] = await Promise.all([
      listar(eu),
      banco('chamadas_de_amigos', { p_eu: eu }),
      banco('listar_bloqueios', { p_eu: eu })
    ])
    // Com os ids, o aplicativo não conta como nova uma mensagem de quem a pessoa bloqueou.
    const bloqueadas = bloqueios.map((b: { id: string }) => b.id)
    return c.json({ eu, voz: voz.disponivel, chamadas, bloqueadas, servidores: lista.map(({ giro, ...s }) => ({ ...s, avisos: canal(s.id, giro) })) })
  })

  app.post('/servidores', async (c) => {
    const dados = lerServidor(await c.req.json().catch(() => null))
    if (!dados) return c.json({ erro: 'Digite um nome para o servidor.' }, 400)
    const eu = (await c.get('conta')()).id
    const { id, recusa } = await banco('criar_servidor', { p_eu: eu, ...dados })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    await avisarPessoa(eu)
    return c.json({ id })
  })

  const lerCodigo = (valor: unknown) => String(valor ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

  /** O servidor de um convite, para a pessoa ver antes de aceitar. */
  app.get('/convites/:convite', async (c) => {
    const pedido = { p_eu: (await c.get('conta')()).id, p_convite: lerCodigo(c.req.param('convite')) }
    const convite = await banco('espiar_convite', pedido)
    return convite ? c.json({ convite }) : c.json({ erro: RECUSAS.convite }, 404)
  })

  app.post('/convites', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const eu = (await c.get('conta')()).id
    const { id, giro, recusa } = await banco('aceitar_convite', { p_eu: eu, p_convite: lerCodigo(corpo?.convite) })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    await tocar(
      { canal: canal(id, giro), dados: { servidor: id, tipo: 'servidor' } },
      { canal: canalDaPessoa(segredo, eu), dados: { tipo: 'servidores' } }
    )
    return c.json({ id })
  })

  // Vale também para o endereço sem nada depois do servidor.
  app.use('/servidores/:servidor/*', async (c, next) => {
    if (!UUID.test(c.req.param('servidor'))) return c.json({ erro: SEM_ACESSO }, 404)
    await next()
  })

  app.put('/servidores/:servidor', async (c) => {
    const dados = lerServidor(await c.req.json().catch(() => null))
    if (!dados) return c.json({ erro: 'Digite um nome para o servidor.' }, 400)
    const eu = (await c.get('conta')()).id
    const servidor = c.req.param('servidor')
    if (!(await banco('mudar_servidor', { p_eu: eu, p_servidor: servidor, ...dados }))) {
      return c.json({ erro: RECUSAS.permissao }, 403)
    }
    await mudou(eu, servidor)
    return c.json({ ok: true })
  })

  app.delete('/servidores/:servidor', async (c) => {
    const eu = (await c.get('conta')()).id
    const servidor = c.req.param('servidor')
    const giro = (await listar(eu)).find((s) => s.id === servidor.toLowerCase())?.giro
    if (giro === undefined) return c.json({ erro: SEM_ACESSO }, 404)
    if (!(await banco('apagar_servidor', { p_eu: eu, p_servidor: servidor }))) {
      return c.json({ erro: RECUSAS.permissao }, 403)
    }
    await avisar(servidor, giro, { tipo: 'servidor' })
    return c.json({ ok: true })
  })

  app.get('/servidores/:servidor/convite', async (c) => {
    const pedido = { p_eu: (await c.get('conta')()).id, p_servidor: c.req.param('servidor'), p_novo: null }
    const resposta = await banco('ver_convite', pedido)
    return resposta ? c.json(resposta) : c.json({ erro: RECUSAS.permissao }, 403)
  })

  app.post('/servidores/:servidor/convite', async (c) => {
    const pedido = { p_eu: (await c.get('conta')()).id, p_servidor: c.req.param('servidor'), p_novo: sortearCodigo() }
    const resposta = await banco('ver_convite', pedido)
    return resposta ? c.json(resposta) : c.json({ erro: RECUSAS.permissao }, 403)
  })

  app.delete('/servidores/:servidor/convite', async (c) => {
    const pedido = { p_eu: (await c.get('conta')()).id, p_servidor: c.req.param('servidor') }
    if (!(await banco('cancelar_convite', pedido))) return c.json({ erro: RECUSAS.permissao }, 403)
    return c.json({ ok: true })
  })

  /** Um convite com prazo, para quem tiver o link ou só para um amigo. */
  app.post('/servidores/:servidor/links', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const para = corpo?.para ?? null
    if (!HORAS_DOS_LINKS.includes(corpo?.horas) || (para !== null && (typeof para !== 'string' || !UUID.test(para)))) return c.json({ erro: 'Convite inválido.' }, 400)
    const { recusa, ...link } = await banco('criar_link', {
      p_eu: (await c.get('conta')()).id,
      p_servidor: c.req.param('servidor'),
      p_codigo: sortearCodigo(),
      p_horas: corpo.horas,
      p_para: para
    })
    return recusa ? c.json({ erro: RECUSAS[recusa] }, recusa === 'permissao' ? 403 : 400) : c.json(link)
  })

  app.delete('/servidores/:servidor/links/:codigo', async (c) => {
    const pedido = {
      p_eu: (await c.get('conta')()).id,
      p_servidor: c.req.param('servidor'),
      p_codigo: lerCodigo(c.req.param('codigo'))
    }
    if (!(await banco('cancelar_link', pedido))) return c.json({ erro: RECUSAS.permissao }, 403)
    return c.json({ ok: true })
  })

  app.get('/servidores/:servidor/membros', async (c) => {
    const membros = await banco('listar_membros', {
      p_eu: (await c.get('conta')()).id,
      p_servidor: c.req.param('servidor')
    })
    return membros ? c.json({ membros }) : c.json({ erro: SEM_ACESSO }, 404)
  })

  app.put('/servidores/:servidor/membros/:pessoa', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    if (!PAPEIS.includes(corpo?.papel)) return c.json({ erro: 'Papel inválido.' }, 400)
    const eu = (await c.get('conta')()).id
    const { servidor, pessoa } = c.req.param()
    const mudado =
      UUID.test(pessoa) &&
      (await banco('mudar_papel', { p_eu: eu, p_servidor: servidor, p_pessoa: pessoa, p_papel: corpo.papel }))
    if (!mudado) return c.json({ erro: RECUSAS.permissao }, 403)
    await mudou(eu, servidor)
    return c.json({ ok: true })
  })

  /** Remove alguém. Com `eu` no lugar da pessoa, sai do servidor. */
  app.delete('/servidores/:servidor/membros/:pessoa', async (c) => {
    const eu = (await c.get('conta')()).id
    const { servidor } = c.req.param()
    const pessoa = c.req.param('pessoa') === 'eu' ? eu : c.req.param('pessoa')
    if (!UUID.test(pessoa)) return c.json({ erro: RECUSAS.sumiu }, 404)
    const { giro, recusa } = await banco('remover_membro', { p_eu: eu, p_servidor: servidor, p_pessoa: pessoa })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    // Quem saiu também ouve este, o último do canal antigo.
    await avisar(servidor, giro, { tipo: 'servidor' })
    return c.json({ ok: true })
  })

  app.post('/servidores/:servidor/canais', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const nome = limpar(corpo?.nome, NOME_MAXIMO)
    if (!nome || !['texto', 'voz'].includes(corpo.tipo)) return c.json({ erro: 'Digite um nome para o canal.' }, 400)
    const eu = (await c.get('conta')()).id
    const servidor = c.req.param('servidor')
    const { id, recusa } = await banco('criar_canal', { p_eu: eu, p_servidor: servidor, p_tipo: corpo.tipo, p_nome: nome })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    await mudou(eu, servidor)
    return c.json({ id })
  })

  app.use('/canais/:canal/*', async (c, next) => {
    if (!NUMERO.test(c.req.param('canal'))) return c.json({ erro: RECUSAS.canal }, 404)
    await next()
  })

  app.put('/canais/:canal', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const nome = limpar(corpo?.nome, NOME_MAXIMO)
    if (!nome) return c.json({ erro: 'Digite um nome para o canal.' }, 400)
    const eu = (await c.get('conta')()).id
    const id = c.req.param('canal')
    const servidor = await banco('renomear_canal', { p_eu: eu, p_canal: id, p_nome: nome })
    if (!servidor) return c.json({ erro: RECUSAS.permissao }, 403)
    await mudou(eu, servidor)
    return c.json({ ok: true })
  })

  app.delete('/canais/:canal', async (c) => {
    const eu = (await c.get('conta')()).id
    const id = c.req.param('canal')
    const servidor = await banco('apagar_canal', { p_eu: eu, p_canal: id })
    if (!servidor) return c.json({ erro: RECUSAS.permissao }, 403)
    await mudou(eu, servidor)
    return c.json({ ok: true })
  })

  app.get('/canais/:canal/mensagens', async (c) => {
    const antes = c.req.query('antes') ?? ''
    const lido = await banco('ler_canal', {
      p_eu: (await c.get('conta')()).id,
      p_canal: c.req.param('canal'),
      p_antes: NUMERO.test(antes) ? antes : null
    })
    return lido ? c.json(await album.completar(lido)) : c.json({ erro: RECUSAS.canal }, 404)
  })

  app.get('/canais/:canal/fixadas', async (c) => {
    const lido = await banco('ver_fixadas', { p_eu: (await c.get('conta')()).id, p_canal: c.req.param('canal') })
    return lido ? c.json(await album.completar(lido)) : c.json({ erro: RECUSAS.canal }, 404)
  })

  app.get('/canais/:canal/busca', async (c) => {
    const busca = limpar(c.req.query('texto'), BUSCA_MAXIMA)
    if (!busca) return c.json({ erro: 'Digite o que procurar.' }, 400)
    const pedido = { p_eu: (await c.get('conta')()).id, p_canal: c.req.param('canal'), p_busca: busca }
    const lido = await banco('buscar_no_canal', pedido)
    return lido ? c.json(await album.completar(lido)) : c.json({ erro: RECUSAS.canal }, 404)
  })

  /** Vale só para quem pediu, em todos os aparelhos dela. */
  app.put('/canais/:canal/silenciado', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const eu = (await c.get('conta')()).id
    const pedido = { p_eu: eu, p_canal: c.req.param('canal'), p_silenciado: corpo?.silenciado === true }
    if (!(await banco('silenciar_canal', pedido))) return c.json({ erro: RECUSAS.canal }, 404)
    await avisarPessoa(eu)
    return c.json({ ok: true })
  })

  app.post('/canais/:canal/mensagens', async (c) => {
    const mensagem = lerMensagem(await c.req.json().catch(() => null))
    if ('erro' in mensagem) return c.json(mensagem, 400)
    const eu = (await c.get('conta')()).id
    const onde = c.req.param('canal')
    const { id, servidor, giro, recusa } = await banco('enviar_no_canal', { p_eu: eu, p_canal: onde, ...mensagem })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    await avisar(servidor, giro, { tipo: 'mensagem', canal: Number(onde), id, de: eu })
    return c.json({ id })
  })

  app.put('/canais/:canal/lida', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    if (!Number.isSafeInteger(corpo?.ate)) return c.json({ erro: 'Mensagem inválida.' }, 400)
    const eu = (await c.get('conta')()).id
    await banco('marcar_canal_lido', { p_eu: eu, p_canal: c.req.param('canal'), p_ate: corpo.ate })
    // Os outros aparelhos da pessoa também zeram a contagem.
    const dados = { tipo: 'lida', canal: Number(c.req.param('canal')), ate: corpo.ate }
    await tocar({ canal: canalDaPessoa(segredo, eu), dados })
    return c.json({ ok: true })
  })

  /** Reagir e fixar mudam uma mensagem que já existe, e quem está com o canal aberto busca de novo. */
  app.put('/canais/:canal/mensagens/:id/:mudanca{reacao|fixada}', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const { id, mudanca } = c.req.param()
    const reacao = mudanca === 'reacao' ? lerReacao(corpo) : null
    if (!NUMERO.test(id) || (mudanca === 'reacao' && !reacao)) return c.json({ erro: 'Pedido inválido.' }, 400)
    const pedido = { p_eu: (await c.get('conta')()).id, p_id: id }
    const { recusa, canal: onde, servidor, giro } = reacao
      ? await banco('reagir_no_canal', { ...pedido, ...reacao })
      : await banco('fixar_no_canal', { ...pedido, p_fixar: corpo?.fixada === true })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    await avisar(servidor, giro, { tipo: 'mudou', canal: onde })
    return c.json({ ok: true })
  })

  app.delete('/canais/:canal/mensagens/:id', async (c) => {
    const id = c.req.param('id')
    const apagada = NUMERO.test(id) && (await banco('apagar_do_canal', { p_eu: (await c.get('conta')()).id, p_id: id }))
    if (apagada) await avisar(apagada.servidor, apagada.giro, { tipo: 'apagada', canal: apagada.canal })
    return c.json({ ok: true })
  })

  return app
}
