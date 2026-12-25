import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import { limpar, sortearCodigo, type Variaveis } from './contas.ts'
import { canalDaPessoa, NUMERO, UUID, type Aviso, type Campainha } from './conversas.ts'
import { acordarPessoa, type Despertador } from './despertador.ts'
import { idiomaDe } from './idioma.ts'
import { canalDoServidor } from './servidores.ts'

const CODIGO = /^[A-Z0-9]{8}$/
const APP_ID = /^\d{1,10}$/
const NOME_MAXIMO = 60
const JOGO_MAXIMO = 120
const VAGAS = { minimo: 2, maximo: 20 }
const CONVIDADOS_MAXIMO = 19
const JOGOS_MAXIMO = 3000
const PESSOAS_MAXIMO = 15
/** Página que abre a partida no Kymera. Dentro do aplicativo, o link vira o cartão dela. */
const LINK = 'https://kymera.ornsoft.com.br/partida/'

const RECUSAS: Record<string, string> = {
  quando: 'Escolha uma hora de agora até daqui a 90 dias.',
  muitas_partidas: 'Você já tem 20 partidas marcadas, que é o limite. Cancele alguma.',
  canal: 'Esse canal não existe mais.',
  voz: 'Essa sala de voz não é do mesmo servidor.',
  amigos: 'Só dá para convidar os seus amigos.',
  limite: 'Você enviou mensagens demais. Espere um minuto.',
  sumiu: 'Essa partida foi cancelada, já passou ou não é para você.',
  dono: 'Quem criou a partida não sai dela. Dá para cancelar.',
  lotada: 'Todas as vagas já foram ocupadas.'
}

/** O mesmo jogo tem a mesma chave em qualquer loja: `Pokémon™ Go` e `pokemon go`. */
export function chaveDoJogo(nome: string): string {
  const chave = nome.replace(/[™®©]/g, '').normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
  return [...(chave || nome.toLowerCase())].slice(0, JOGO_MAXIMO).join('')
}

/** Lista de jogos do aplicativo, sem repetidos, ou `null` se não for uma. */
function lerJogos(valor: unknown) {
  if (!Array.isArray(valor) || valor.length > JOGOS_MAXIMO) return null
  const jogos = new Map<string, { chave: string; loja: string; nome: string; steam: string | null; oculto: boolean | null }>()
  for (const jogo of valor) {
    const nome = limpar(jogo?.nome, JOGO_MAXIMO)
    if (!nome) continue
    const steam = APP_ID.test(jogo.appId) ? String(jogo.appId) : null
    const loja = steam ? 'steam' : 'outra'
    const chave = chaveDoJogo(nome)
    const oculto = typeof jogo.oculto === 'boolean' ? jogo.oculto : null
    jogos.set(`${loja} ${chave}`, { chave, loja, nome, steam, oculto })
  }
  // O mesmo jogo em duas lojas: na dúvida, fica fora da lista.
  const ocultos = new Set([...jogos.values()].filter((j) => j.oculto).map((j) => j.chave))
  return [...jogos.values()].map((j) => (ocultos.has(j.chave) ? { ...j, oculto: true } : j))
}

const lerIds = (valor: unknown, maximo: number): string[] | null =>
  Array.isArray(valor) && valor.length <= maximo && valor.every((id) => typeof id === 'string' && UUID.test(id)) ? valor : null

/** Partidas marcadas e jogos em comum. Todas as rotas valem para quem está na sessão. */
export function rotasDePartidas(banco: Banco, segredo: string, campainha: Campainha | null, despertador: Despertador | null) {
  const app = new Hono<{ Variables: Variaveis }>()

  const tocar = (avisos: Aviso[]) =>
    // Sem o aviso, a novidade aparece na próxima busca do aplicativo.
    campainha?.tocar(avisos).catch((erro) => console.error('Campainha:', erro))

  interface Ouvintes {
    servidor: string | null
    giro: number | null
    pessoas: string[]
  }
  const ouvintes = (codigo: string): Promise<Ouvintes | null> => banco('ouvintes_da_partida', { p_codigo: codigo })
  /** Quem participa recebe no próprio canal, e o servidor inteiro recebe no dele, para os cartões abertos. */
  const avisar = (codigo: string, quem: Ouvintes | null): Aviso[] => {
    if (!quem) return []
    const dados = { tipo: 'partida', partida: codigo }
    return [
      ...quem.pessoas.map((p) => ({ canal: canalDaPessoa(segredo, p), dados: { ...dados, minha: true } })),
      ...(quem.servidor ? [{ canal: canalDoServidor(segredo, quem.servidor, quem.giro!), dados }] : [])
    ]
  }

  app.get('/partidas', async (c) => c.json({ partidas: await banco('listar_partidas', { p_eu: (await c.get('conta')()).id }) }))

  app.post('/partidas', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const nome = limpar(corpo?.nome, NOME_MAXIMO)
    const jogo = limpar(corpo?.jogo?.nome, JOGO_MAXIMO)
    if (!nome) return c.json({ erro: 'Digite um nome para a partida.' }, 400)
    if (!jogo) return c.json({ erro: 'Escolha um jogo.' }, 400)
    const quando = typeof corpo.quando === 'string' ? Date.parse(corpo.quando) : NaN
    if (Number.isNaN(quando)) return c.json({ erro: RECUSAS.quando }, 400)
    const { vagas, canal = null, voz = null } = corpo
    if (!Number.isInteger(vagas) || vagas < VAGAS.minimo || vagas > VAGAS.maximo) {
      return c.json({ erro: `Escolha de ${VAGAS.minimo} a ${VAGAS.maximo} vagas.` }, 400)
    }
    const convidados = lerIds(corpo.convidados ?? [], CONVIDADOS_MAXIMO)
    const numero = (valor: unknown) => valor === null || NUMERO.test(String(valor))
    if (!convidados || !numero(canal) || !numero(voz)) return c.json({ erro: 'Pedido inválido.' }, 400)
    if (canal === null && convidados.length === 0) {
      return c.json({ erro: 'Escolha um canal ou convide pelo menos um amigo.' }, 400)
    }
    const eu = (await c.get('conta')()).id
    const codigo = sortearCodigo()
    const { mensagem, recusa } = await banco('criar_partida', {
      p_eu: eu,
      p_codigo: codigo,
      p_nome: nome,
      p_jogo: jogo,
      p_jogo_steam: APP_ID.test(corpo.jogo.appId) ? String(corpo.jogo.appId) : null,
      p_quando: new Date(quando).toISOString(),
      p_vagas: vagas,
      p_canal: canal,
      p_voz: voz,
      p_lembrar: corpo.lembrar !== false,
      p_convidados: convidados,
      // A hora fica no cartão, porque o servidor não sabe o fuso de quem lê.
      p_texto: `${idiomaDe(c) === 'en' ? 'Want to play' : 'Bora jogar'} ${jogo}? ${nome}: ${LINK}${codigo}`
    })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    const quem = await ouvintes(codigo)
    const amigos = [...new Set(convidados)]
    await Promise.all([
      tocar([
        ...avisar(codigo, quem),
        ...(canal !== null && quem?.servidor
          ? [
              {
                canal: canalDoServidor(segredo, quem.servidor, quem.giro!),
                dados: { servidor: quem.servidor, tipo: 'mensagem', canal: Number(canal), id: mensagem, de: eu }
              }
            ]
          : []),
        ...(amigos.length > 0 ? [eu, ...amigos] : []).map((p) => ({ canal: canalDaPessoa(segredo, p), dados: { tipo: 'conversas' } }))
      ]),
      ...amigos.map((amigo) => acordarPessoa(banco, despertador, amigo, 'mensagem'))
    ])
    return c.json({ codigo })
  })

  app.use('/partidas/:codigo', async (c, next) => {
    if (!CODIGO.test(c.req.param('codigo'))) return c.json({ erro: RECUSAS.sumiu }, 404)
    await next()
  })

  app.get('/partidas/:codigo', async (c) => {
    const partida = await banco('ver_partida', { p_eu: (await c.get('conta')()).id, p_codigo: c.req.param('codigo') })
    return partida ? c.json({ partida }) : c.json({ erro: RECUSAS.sumiu }, 404)
  })

  app.put('/partidas/:codigo', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    if (typeof corpo?.vai !== 'boolean') return c.json({ erro: 'Pedido inválido.' }, 400)
    const eu = (await c.get('conta')()).id
    const codigo = c.req.param('codigo')
    const resposta = await banco('responder_partida', { p_eu: eu, p_codigo: codigo, p_vai: corpo.vai })
    if (resposta !== 'ok') return c.json({ erro: RECUSAS[resposta] }, resposta === 'sumiu' ? 404 : 400)
    const [partida, quem] = await Promise.all([banco('ver_partida', { p_eu: eu, p_codigo: codigo }), ouvintes(codigo)])
    await tocar(avisar(codigo, quem))
    return c.json({ partida })
  })

  app.delete('/partidas/:codigo', async (c) => {
    const codigo = c.req.param('codigo')
    const quem = await ouvintes(codigo)
    if (!(await banco('cancelar_partida', { p_eu: (await c.get('conta')()).id, p_codigo: codigo }))) {
      return c.json({ erro: RECUSAS.sumiu }, 404)
    }
    await tocar(avisar(codigo, quem))
    return c.json({ ok: true })
  })

  app.get('/partilha', async (c) => c.json(await banco('ver_partilha', { p_eu: (await c.get('conta')()).id })))

  app.put('/partilha', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    if (![null, 'amigos', 'servidores'].includes(corpo?.com)) return c.json({ erro: 'Opção inválida.' }, 400)
    const jogos = lerJogos(corpo.com === null ? [] : corpo.jogos)
    if (!jogos) return c.json({ erro: 'Lista de jogos inválida.' }, 400)
    const pedido = { p_eu: (await c.get('conta')()).id, p_com: corpo.com, p_jogos: jogos, p_so_steam: corpo.soSteam === true }
    await banco('mudar_partilha', pedido)
    return c.json({ ok: true })
  })

  /** `ligada` é falso para quem não compartilha, e nesse caso nada é guardado. */
  app.put('/partilha/jogos', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const jogos = lerJogos(corpo?.jogos)
    if (!jogos) return c.json({ erro: 'Lista de jogos inválida.' }, 400)
    const pedido = { p_eu: (await c.get('conta')()).id, p_jogos: jogos, p_so_steam: corpo.soSteam === true }
    return c.json({ ligada: Boolean(await banco('guardar_jogos', pedido)) })
  })

  /** Os jogos que estas pessoas e quem pede têm e escolheram compartilhar. */
  app.post('/comuns', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const pessoas = lerIds(corpo?.pessoas, PESSOAS_MAXIMO)
    if (!pessoas) return c.json({ erro: `Escolha até ${PESSOAS_MAXIMO} pessoas.` }, 400)
    const comuns = await banco('jogos_em_comum', { p_eu: (await c.get('conta')()).id, p_pessoas: pessoas })
    return comuns ? c.json(comuns) : c.json({ erro: 'Escolha compartilhar os seus jogos para ver os que vocês têm em comum.' }, 403)
  })

  return app
}
