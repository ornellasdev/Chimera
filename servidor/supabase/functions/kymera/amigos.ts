import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import { limpar, sortearCodigo, UUID, type Variaveis } from './contas.ts'
import type { PerfilSteam } from './steam.ts'

const ESTADOS = ['online', 'ausente', 'invisivel']

const RECUSAS: Record<string, string> = {
  desconhecido: 'Ninguém tem esse código. Confira com a pessoa.',
  proprio: 'Esse código é o seu.',
  bloqueada: 'Você bloqueou essa pessoa. Para pedir amizade, desbloqueie nas configurações.',
  amigos: 'Vocês já são amigos.',
  limite: 'Você chegou ao limite de 500 amigos e pedidos.'
}

/** Jogo aberto, como o aplicativo informou, ou `null` se não houver um válido. */
function lerJogo(jogo: any): { nome: string; appId: string | null } | null {
  const nome = limpar(jogo?.nome, 120)
  if (!nome) return null
  return { nome, appId: /^\d{1,10}$/.test(jogo.appId) ? String(jogo.appId) : null }
}

/** Sem um aviso novo, a música do computador some junto com a pessoa. */
const SEGUNDOS_DA_MUSICA = 7 * 60
/** Uma faixa mais longa do que isso é rara, e o celular avisa de novo na próxima. */
const LIMITE_DA_MUSICA = 60 * 60

/** Música do Spotify, como o aplicativo informou, ou `null` se não houver uma válida. */
function lerMusica(musica: any): { p_musica: string | null; p_artista: string | null; p_faixa: string | null } {
  const nome = limpar(musica?.nome, 200)
  const artista = limpar(musica?.artista, 200)
  if (!nome || !artista) return { p_musica: null, p_artista: null, p_faixa: null }
  return { p_musica: nome, p_artista: artista, p_faixa: /^[A-Za-z0-9]{22}$/.test(musica.faixa) ? musica.faixa : null }
}

/** Rotas dos amigos. Todas valem para quem está na sessão. */
export function rotasDeAmigos(banco: Banco, perfil: (steamId: string) => Promise<PerfilSteam>) {
  const app = new Hono<{ Variables: Variaveis }>()

  /** O aplicativo chama de tempos em tempos: diz como a pessoa está e recebe os amigos dela. */
  app.post('/presenca', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    if (!ESTADOS.includes(corpo?.estado)) return c.json({ erro: 'Situação inválida.' }, 400)
    const jogo = lerJogo(corpo.jogo)
    const { id, steamId } = await c.get('conta')()
    const lista = await banco('marcar_presenca', {
      p_eu: id,
      // Fechar o Kymera no computador não esconde o que a pessoa mostra pelo celular.
      p_estado: corpo.estado === 'invisivel' && corpo.saindo === true ? 'saiu' : corpo.estado,
      p_jogo: jogo?.nome ?? null,
      p_jogo_steam: jogo?.appId ?? null
    })
    // Só vem de quem ligou a opção.
    if (corpo.musica !== undefined) {
      await banco('marcar_musica', {
        p_eu: id,
        ...lerMusica(corpo.musica),
        p_segundos: SEGUNDOS_DA_MUSICA,
        p_no_celular: false
      })
    }
    if (lista.perfilVencido && steamId) {
      // Com a Steam fora do ar, os amigos veem o nome e a foto de antes.
      await perfil(steamId)
        .then(({ nome, avatar }) => banco('atualizar_perfil', { p_eu: id, p_nome: nome, p_avatar: avatar }))
        .catch((erro) => console.error('Perfil:', erro))
    }
    const { perfilVencido: _, ...amigos } = lista
    return c.json(amigos)
  })

  /** O celular diz qual jogo está aberto nele. O jogo do computador continua como está. */
  app.post('/celular', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const jogo = limpar(corpo?.jogo, 120) || null
    const invisivel = await banco('marcar_jogo_no_celular', { p_eu: (await c.get('conta')()).id, p_jogo: jogo })
    return c.json({ invisivel: Boolean(invisivel) })
  })

  /** O celular diz qual música toca nele e quantos segundos faltam para ela acabar. */
  app.post('/musica', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const segundos = Number.isFinite(corpo?.segundos) ? Math.round(corpo.segundos) : SEGUNDOS_DA_MUSICA
    const invisivel = await banco('marcar_musica', {
      p_eu: (await c.get('conta')()).id,
      ...lerMusica(corpo?.musica),
      p_segundos: Math.min(Math.max(segundos, 1), LIMITE_DA_MUSICA),
      p_no_celular: true
    })
    return c.json({ invisivel: Boolean(invisivel) })
  })

  /** Só a lista, sem mudar a situação da pessoa. O celular usa esta, para não apagar o jogo aberto no computador. */
  app.get('/amigos', async (c) => {
    const { perfilVencido: _, ...amigos } = await banco('listar_amigos', { p_eu: (await c.get('conta')()).id })
    return c.json(amigos)
  })

  app.post('/amigos', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const codigo = String(corpo?.codigo ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
    const resultado = await banco('pedir_amizade', { p_eu: (await c.get('conta')()).id, p_codigo: codigo })
    const recusa = RECUSAS[resultado]
    return recusa ? c.json({ erro: recusa }, 400) : c.json({ resultado })
  })

  app.put('/amigos/:id', async (c) => {
    const id = c.req.param('id')
    const aceito = UUID.test(id) && (await banco('aceitar_amizade', { p_eu: (await c.get('conta')()).id, p_id: id }))
    return aceito ? c.json({ ok: true }) : c.json({ erro: 'Esse pedido não existe mais.' }, 404)
  })

  /** Recusa ou cancela um pedido, ou desfaz a amizade. A outra pessoa não é avisada. */
  app.delete('/amigos/:id', async (c) => {
    const id = c.req.param('id')
    if (UUID.test(id)) await banco('desfazer_amizade', { p_eu: (await c.get('conta')()).id, p_id: id })
    return c.json({ ok: true })
  })

  app.post('/codigo', async (c) => {
    await banco('trocar_codigo', { p_eu: (await c.get('conta')()).id, p_codigo: sortearCodigo() })
    return c.json({ ok: true })
  })

  /** Apaga tudo o que o banco guarda sobre a pessoa, junto com as amizades. */
  app.delete('/', async (c) => {
    const { id, administra } = await c.get('conta')()
    // Sem ela, ninguém cuidaria do Kymera.
    if (administra) return c.json({ erro: 'A conta que administra o Kymera não pode ser apagada.' }, 409)
    await banco('apagar_pessoa', { p_eu: id })
    return c.json({ ok: true })
  })

  return app
}
