import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import type { Variaveis } from './contas.ts'
import { canalDaPessoa, NUMERO, UUID, type Aviso, type Campainha } from './conversas.ts'
import { acordarPessoa, type Despertador } from './despertador.ts'
import type { Rele } from './rele.ts'
import { canalDoServidor } from './servidores.ts'

/** Só texto no formato de UUID; uma lista com um UUID dentro também passaria no `test`. */
const uuid = (valor: unknown): valor is string => typeof valor === 'string' && UUID.test(valor)

const SDP_MAXIMO = 50_000
const SINAIS = ['oferta', 'resposta']

const RECUSAS: Record<string, string> = {
  canal: 'Essa sala não existe mais.',
  amigo: 'Vocês não são mais amigos.',
  lotada: 'A sala já tem 8 pessoas, que é o limite.',
  fora: 'Você não está mais nessa chamada.',
  desligada: 'As chamadas ainda não estão ligadas no Kymera.',
  oculto: 'O Kymera ainda não consegue ocultar o seu IP. Para entrar mesmo assim, desligue essa opção nas Configurações.'
}

const booleano = (valor: unknown) => (typeof valor === 'boolean' ? valor : null)

/** Avisa as salas em que alguém sumiu ou de onde foi tirado. */
export type Faxina = () => Promise<void>

/**
 * Chamadas. O som e a tela vão direto de um aparelho ao outro, e aqui fica só quem está em cada sala.
 * O servidor também entrega a cada um a descrição da conexão do outro.
 */
export function criarVoz(
  banco: Banco,
  segredo: string,
  campainha: Campainha | null,
  despertador: Despertador | null,
  rele: Rele | null
) {
  const app = new Hono<{ Variables: Variaveis }>()

  /**
   * Conta a todos quem está na sala. Devolve o mesmo para quem pediu. Com `cadaUm`, avisa também cada
   * pessoa que está nela, porque o canal do servidor muda quando alguém é removido.
   */
  async function avisar(sala: string, cadaUm = false) {
    const [agora, ouvintes] = await Promise.all([
      banco('ver_sala', { p_sala: sala }),
      banco('ouvintes_da_sala', { p_sala: sala })
    ])
    const avisos: Aviso[] = []
    if (ouvintes?.amigos) {
      const [a, b] = ouvintes.amigos as [string, string]
      for (const [pessoa, amigo] of [[a, b], [b, a]] as const) {
        avisos.push({ canal: canalDaPessoa(segredo, pessoa), dados: { tipo: 'voz', amigo, ...agora } })
      }
    } else if (ouvintes) {
      const { canal, servidor, giro } = ouvintes
      avisos.push({ canal: canalDoServidor(segredo, servidor, giro), dados: { tipo: 'voz', canal, ...agora } })
      for (const { id } of cadaUm ? agora.pessoas : []) {
        avisos.push({ canal: canalDaPessoa(segredo, id), dados: { tipo: 'voz', canal, ...agora } })
      }
    }
    if (avisos.length > 0) await campainha?.tocar(avisos).catch((erro) => console.error('Campainha:', erro))
    return agora
  }

  const faxina: Faxina = async () => {
    try {
      await Promise.all(((await banco('limpar_voz', {})) as string[]).map((sala) => avisar(sala, true)))
    } catch (erro) {
      console.error('Faxina da voz:', erro)
    }
  }

  const recusar = (motivo: string) => Response.json({ erro: RECUSAS[motivo] }, { status: motivo === 'fora' ? 410 : 400 })

  app.use('/voz/*', async (_, next) => {
    if (!campainha) return recusar('desligada')
    await next()
  })

  /** Entra na sala de um canal ou liga para um amigo. */
  app.post('/voz/entrar', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const canal = ['number', 'string'].includes(typeof corpo?.canal) && NUMERO.test(String(corpo.canal)) ? corpo.canal : null
    const amigo = canal === null && uuid(corpo?.amigo) ? corpo.amigo : null
    if (canal === null && amigo === null) return c.json({ erro: 'Pedido inválido.' }, 400)
    // Só o servidor no meio esconde o IP. Sem ele, é melhor não ligar.
    if (corpo.oculto === true && !rele) return recusar('oculto')
    const bilhete = randomUUID()
    const { sala, antes, recusa } = await banco('entrar_na_voz', {
      p_eu: (await c.get('conta')()).id,
      p_canal: canal,
      p_amigo: amigo,
      p_bilhete: bilhete,
      p_mudo: corpo.mudo === true,
      p_surdo: corpo.surdo === true,
      // Falta nos aplicativos até a 0.24.0, e é assim que os novos sabem que eles não recebem a câmera à parte.
      p_camera: booleano(corpo.camera)
    })
    if (recusa) return recusar(recusa)
    const [agora] = await Promise.all([avisar(sala), antes && avisar(antes), faxina()])
    // Com o aplicativo aberto, o aviso da sala já faz o telefone do amigo tocar.
    if (amigo && agora.pessoas.length === 1) await acordarPessoa(banco, despertador, amigo, 'chamada')
    return c.json({ bilhete, rele, ...agora })
  })

  /** Sinal de vida, a cada minuto, com o microfone, o fone, a tela e a câmera. */
  app.put('/voz', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    if (!uuid(corpo?.bilhete)) return recusar('fora')
    const chamada = await banco('manter_voz', {
      p_eu: (await c.get('conta')()).id,
      p_bilhete: corpo.bilhete,
      p_mudo: booleano(corpo.mudo),
      p_surdo: booleano(corpo.surdo),
      p_tela: booleano(corpo.tela),
      p_camera: booleano(corpo.camera)
    })
    if (!chamada) return recusar('fora')
    await faxina()
    return c.json(chamada.mudou ? await avisar(chamada.sala) : await banco('ver_sala', { p_sala: chamada.sala }))
  })

  app.delete('/voz', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const eu = (await c.get('conta')()).id
    const sala = uuid(corpo?.bilhete) && (await banco('sair_da_voz', { p_eu: eu, p_bilhete: corpo.bilhete }))
    if (sala) await avisar(sala)
    return c.json({ ok: true })
  })

  /** Diz a quem ligou que a pessoa não vai atender. */
  app.post('/voz/recusar', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const eu = (await c.get('conta')()).id
    if (!uuid(corpo?.amigo) || !(await banco('sao_amigos', { p_eu: eu, p_com: corpo.amigo }))) return recusar('amigo')
    await campainha!
      .tocar([
        { canal: canalDaPessoa(segredo, corpo.amigo), dados: { tipo: 'recusada', amigo: eu } },
        // Os outros aparelhos da pessoa param de tocar.
        { canal: canalDaPessoa(segredo, eu), dados: { tipo: 'recusei', amigo: corpo.amigo } }
      ])
      .catch((erro) => console.error('Campainha:', erro))
    return c.json({ ok: true })
  })

  /**
   * Entrega a descrição da conexão a uma pessoa da mesma sala. Ela contém o IP de quem envia, a não
   * ser que ele esteja oculto, então não vai para mais ninguém nem fica guardada.
   */
  app.post('/voz/sinal', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const { bilhete, para, entrou, sinal, vez, sdp } = corpo ?? {}
    if (!SINAIS.includes(sinal) || !uuid(vez) || typeof sdp !== 'string' || !sdp || sdp.length > SDP_MAXIMO) {
      return c.json({ erro: 'Pedido inválido.' }, 400)
    }
    const eu = (await c.get('conta')()).id
    if (!uuid(bilhete) || !uuid(para)) return c.json({ erro: 'Pedido inválido.' }, 400)
    const juntos = await banco('juntos_na_voz', { p_eu: eu, p_bilhete: bilhete, p_com: para })
    // A outra pessoa saiu, ou entrou de novo depois desta descrição.
    if (!juntos || juntos.com !== entrou) return c.json({ entregue: false })
    await campainha!.tocar([
      {
        canal: canalDaPessoa(segredo, para),
        dados: { tipo: 'sinal', de: eu, entrou: juntos.eu, para: entrou, sinal, vez, sdp }
      }
    ])
    return c.json({ entregue: true })
  })

  return { rotas: app, faxina, disponivel: campainha !== null }
}
