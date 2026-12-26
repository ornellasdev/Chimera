import { Buffer } from 'node:buffer'
import { createHash, createHmac, randomInt, randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import { lerEmail, type Carteiro } from './email.ts'
import type { Porteiro } from './humano.ts'
import type { Identidade } from './provedores.ts'
import type { Selo } from './selo.ts'
import { idiomaDe } from './idioma.ts'
import type { PerfilSteam } from './steam.ts'

export const PROVEDORES = ['steam', 'google', 'epic', 'email'] as const
export type NomeDoProvedor = (typeof PROVEDORES)[number]

/** Conta do Kymera, como o banco a guarda. */
export interface Conta {
  id: string
  nome: string
  avatar: string | null
  nomeEscolhido: boolean
  /** O avatar é uma foto que a pessoa enviou. */
  fotoEscolhida: boolean
  descricao: string
  /** Jogo da arte do perfil, ou `null` para o mais jogado. */
  fundo: string | null
  /** Administra a plataforma. Só o painel do Supabase muda isso. */
  administra: boolean
  /** A administração suspendeu a conta, que não entra mais. */
  suspensa: boolean
  /** Quando a suspensão acaba, ou `null` se não tiver prazo. */
  suspensaAte: string | null
  /** O motivo que a administração escreveu, ou `null` nas suspensões antigas. */
  suspensaPor: string | null
  /** Plano que vale agora. Sem `ate`, ele não vence. */
  assinatura: { plano: 'lite' | 'plus' | 'pro'; ate: string | null } | null
  /** O selo que vale agora. Só a administração dá. */
  verificacao: 'criador' | 'personalidade' | 'parceiro' | 'staff' | 'identidade' | null
  steamId: string | null
  logins: { provedor: NomeDoProvedor; rotulo: string | null }[]
}

export type Variaveis = { conta: () => Promise<Conta>; steamId: () => Promise<string | null> }

const CONTATO = 'kymera@ornsoft.com.br'

/** O que a pessoa lê ao tentar entrar em uma conta suspensa. */
export const avisoDeSuspensao = ({ suspensaAte, suspensaPor }: Pick<Conta, 'suspensaAte' | 'suspensaPor'>): string => {
  const ate = suspensaAte && ` até ${new Date(suspensaAte).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`
  return `Esta conta foi suspensa${ate ?? ''} pela administração do Kymera.${suspensaPor ? ` Motivo: ${suspensaPor}` : ''} Para contestar, escreva para ${CONTATO}.`
}

const VALIDADE_CODIGO = 5 * 60
const VALIDADE_SESSAO = 90 * 24 * 60 * 60

const RECUSAS_LIGAR: Record<string, { erro: string; juntar?: true }> = {
  sem_conta: { erro: 'Entre de novo na sua conta.' },
  ja_tem: { erro: 'Sua conta já tem um login desse tipo. Desligue o atual antes de ligar outro.' },
  conflito: {
    erro: 'Esse login é de outra conta do Kymera, que não dá para juntar com esta porque as duas têm um login do mesmo tipo.'
  },
  outra_conta: { erro: 'Esse login já é de outra conta do Kymera.', juntar: true }
}

const RECUSAS_EMAIL: Record<string, string> = {
  espera: 'Já enviamos um código. Espere um minuto para pedir outro.',
  limite: 'Você pediu códigos demais. Tente de novo mais tarde.',
  lotado: 'O Kymera chegou ao limite de e-mails de hoje. Entre de outra forma ou tente amanhã.'
}

export const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i

/** Sem letras e números que se confundem. */
const LETRAS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
export const sortearCodigo = () => Array.from({ length: 8 }, () => LETRAS[randomInt(LETRAS.length)]).join('')

/** Texto de uma linha, sem espaços nas pontas nem caracteres invisíveis. */
export const limpar = (valor: unknown, limite: number): string =>
  typeof valor === 'string' ? [...valor.replace(/\p{C}/gu, '').trim()].slice(0, limite).join('').trim() : ''

/** O mesmo que `limpar`, mas aceita até uma linha vazia seguida e os emojis compostos. */
export const limparTexto = (valor: unknown, limite: number): string =>
  typeof valor === 'string'
    ? [...valor.replace(/[^\P{C}\n\u200d]/gu, '').replace(/\n{3,}/g, '\n\n').trim()].slice(0, limite).join('').trim()
    : ''

const LETRAS_NA_DESCRICAO = 190
/** Os aplicativos enviam fotos de 320 por 320 pixels, que ficam bem abaixo disso. */
const BYTES_NA_FOTO = 80 * 1024

/** JPEG em base64, ou `null` se for outra coisa. */
function lerFoto(valor: unknown): string | null {
  if (typeof valor !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(valor)) return null
  const bytes = Buffer.from(valor, 'base64')
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  return jpeg && bytes.length <= BYTES_NA_FOTO ? bytes.toString('base64') : null
}

interface Opcoes {
  banco: Banco
  selo: Selo
  segredo: string
  /** Endereço em que a internet vê este servidor, sem barra no fim. */
  enderecoPublico: string
  perfil(steamId: string): Promise<PerfilSteam>
  /** `null` enquanto o envio de e-mails não estiver configurado. */
  carteiro: Carteiro | null
  /** `null` enquanto a verificação humana não estiver configurada. */
  porteiro: Porteiro | null
}

/** Liga cada forma de entrar a uma conta do Kymera. */
export class Contas {
  readonly #opcoes: Opcoes

  constructor(opcoes: Opcoes) {
    this.#opcoes = opcoes
  }

  /** Código que o aplicativo troca por uma sessão. Só serve a quem tem o verificador do desafio. */
  criarCodigo(provedor: NomeDoProvedor, { sujeito, rotulo, nome }: Identidade, desafio: string): string {
    const dados = { provedor, sujeito, desafio, ...(rotulo && { rotulo }), ...(nome && { nome }) }
    return this.#opcoes.selo.criar('codigo', dados, VALIDADE_CODIGO)
  }

  criarSessao(pessoa: string): string {
    return this.#opcoes.selo.criar('sessao', { pessoa }, VALIDADE_SESSAO)
  }

  /** Quem fez o login, ou `null` se o código venceu ou é de outro aplicativo. */
  lerCodigo(corpo: any): { provedor: NomeDoProvedor; identidade: Identidade } | null {
    const dados = this.#opcoes.selo.ler('codigo', String(corpo?.codigo ?? ''))
    const desafio = createHash('sha256').update(String(corpo?.verificador ?? '')).digest('base64url')
    if (!dados?.provedor || dados.desafio !== desafio) return null
    return {
      provedor: dados.provedor as NomeDoProvedor,
      identidade: { sujeito: dados.sujeito!, rotulo: dados.rotulo ?? null, nome: dados.nome ?? null }
    }
  }

  /** A Steam às vezes recusa o pedido. O login já foi confirmado, e o perfil se completa depois. */
  async #perfilDaSteam(steamId: string): Promise<PerfilSteam | null> {
    try {
      return await this.#opcoes.perfil(steamId)
    } catch (erro) {
      console.error('Steam: login sem o perfil,', erro instanceof Error ? erro.message : erro)
      return null
    }
  }

  /** Encontra a conta do login, ou cria uma. Devolve o id dela. */
  async entrar(provedor: NomeDoProvedor, { sujeito, rotulo, nome }: Identidade): Promise<string> {
    const daSteam = provedor === 'steam' ? await this.#perfilDaSteam(sujeito) : null
    return this.#opcoes.banco('entrar', {
      p_provedor: provedor,
      p_sujeito: sujeito,
      p_rotulo: daSteam?.nome ?? rotulo,
      p_nome: daSteam?.nome ?? (limpar(nome, 32) || 'Jogador'),
      p_avatar: daSteam?.avatar ?? null,
      p_codigo: sortearCodigo()
    })
  }

  /** Conta da sessão, ou `null` se ela foi apagada. As sessões antigas só dizem o SteamID. */
  async abrir(sessao: Record<string, string>): Promise<Conta | null> {
    const { banco } = this.#opcoes
    const conta = await banco('ver_conta', { p_id: sessao.pessoa ?? null, p_steam: sessao.steamId ?? null })
    if (conta || !sessao.steamId) return conta
    const id = await this.entrar('steam', { sujeito: sessao.steamId, rotulo: null, nome: null })
    return banco('ver_conta', { p_id: id, p_steam: null })
  }

  /** Rotas do login por e-mail, para quem ainda não tem sessão. */
  rotasDeEmail() {
    const { banco, segredo, carteiro, porteiro } = this.#opcoes
    const app = new Hono()
    const resumir = (email: string, numero: string) =>
      createHmac('sha256', segredo).update(`email.${email}.${numero}`).digest('base64url')

    app.post('/', async (c) => {
      if (!carteiro) return c.json({ erro: 'O login por e-mail ainda não está disponível.' }, 503)
      const corpo: any = await c.req.json().catch(() => null)
      const email = lerEmail(corpo?.email)
      if (!email) return c.json({ erro: 'Confira o e-mail digitado.' }, 400)
      if (porteiro && !(await porteiro(corpo.humano, 'email'))) {
        // As versões até a 0.34 não mostram a verificação.
        const erro = corpo.humano
          ? 'Não deu para confirmar que você é uma pessoa. Tente de novo.'
          : 'Reabra ou atualize o Kymera para entrar por e-mail, ou entre de outra forma.'
        return c.json({ erro }, 403)
      }
      const numero = String(randomInt(1_000_000)).padStart(6, '0')
      const situacao = await banco('pedir_codigo_email', { p_email: email, p_resumo: resumir(email, numero) })
      const recusa = RECUSAS_EMAIL[situacao]
      if (recusa) return c.json({ erro: recusa }, 429)
      try {
        await carteiro(email, numero, idiomaDe(c))
      } catch (erro) {
        console.error('E-mail:', erro)
        return c.json({ erro: 'Não foi possível enviar o e-mail. Tente de novo em um minuto.' }, 502)
      }
      return c.json({ ok: true })
    })

    /** Troca o número recebido por um código igual ao dos outros logins. */
    app.post('/conferir', async (c) => {
      const corpo: any = await c.req.json().catch(() => null)
      const email = lerEmail(corpo?.email)
      const numero = String(corpo?.numero ?? '').replace(/\s/g, '')
      const desafio = String(corpo?.desafio ?? '')
      const certo =
        email !== null &&
        /^\d{6}$/.test(numero) &&
        /^[\w-]{43}$/.test(desafio) &&
        (await banco('conferir_codigo_email', { p_email: email, p_resumo: resumir(email, numero) }))
      if (!certo) return c.json({ erro: 'Código errado ou vencido. Confira ou peça outro.' }, 400)
      return c.json({ codigo: this.criarCodigo('email', { sujeito: email, rotulo: email, nome: null }, desafio) })
    })

    return app
  }

  /** Fotos enviadas. Quem tem o endereço vê, como nas da Steam, e ele não dá para adivinhar. */
  rotaDeFotos() {
    const { banco } = this.#opcoes
    const app = new Hono()
    app.get('/:id', async (c) => {
      const id = c.req.param('id')
      const imagem: string | null = UUID.test(id) ? await banco('ver_foto', { p_id: id }) : null
      if (!imagem) return c.json({ erro: 'Foto não encontrada.' }, 404)
      return c.body(new Uint8Array(Buffer.from(imagem, 'base64')), 200, { 'Content-Type': 'image/jpeg' })
    })
    return app
  }

  /** Rotas da própria conta. Todas valem para quem está na sessão. */
  rotas() {
    const { banco, perfil, enderecoPublico } = this.#opcoes
    const app = new Hono<{ Variables: Variaveis }>()

    app.get('/perfil', async (c) => {
      const { id, steamId, logins, nomeEscolhido, fotoEscolhida, descricao, fundo, administra, assinatura, verificacao: selo, suspensa: _, suspensaAte: _ate, suspensaPor: _por, ...guardado } = await c.get('conta')()
      let { nome, avatar } = guardado
      if (steamId) {
        // Com a Steam fora do ar, vale o que o banco guardou.
        const daSteam = await perfil(steamId).catch(() => null)
        if (daSteam) {
          if (!fotoEscolhida) avatar = daSteam.avatar
          if (!nomeEscolhido) nome = daSteam.nome
        }
      }
      const semNome = !nomeEscolhido && !steamId
      // O selo é do nome guardado, menos o de identidade. Um nome novo da Steam ainda não foi confirmado.
      const verificacao = nome === guardado.nome || selo === 'identidade' ? selo : null
      return c.json({ id, steamId, nome, avatar, logins, semNome, fotoEscolhida, descricao, fundo, administra, assinatura, verificacao })
    })

    /** Muda só o que vier no pedido, tudo de uma vez. A foto `null` tira a enviada e volta à da Steam. */
    app.put('/perfil', async (c) => {
      const corpo: any = (await c.req.json().catch(() => null)) ?? {}
      const nome = corpo.nome === undefined ? null : limpar(corpo.nome, 32)
      if (nome === '') return c.json({ erro: 'Digite um nome.' }, 400)
      const fundo = corpo.fundo === undefined ? null : (corpo.fundo ?? '')
      if (fundo && (typeof fundo !== 'string' || !/^steam:\d{1,10}$/.test(fundo))) return c.json({ erro: 'Escolha outro jogo para a capa.' }, 400)
      const imagem = corpo.foto ? lerFoto(corpo.foto) : null
      // `false`, `0` ou texto vazio não são uma foto, nem o pedido para voltar à da Steam.
      if (corpo.foto !== undefined && corpo.foto !== null && !imagem) return c.json({ erro: 'Não deu para usar essa foto. Escolha outra.' }, 400)

      const { id, steamId } = await c.get('conta')()
      const foto = imagem && randomUUID()
      let avatar = foto && `${enderecoPublico}/foto/${foto}`
      if (corpo.foto === null && steamId) avatar = (await perfil(steamId).catch(() => null))?.avatar ?? null
      await banco('editar_perfil', {
        p_eu: id,
        p_nome: nome,
        p_descricao: corpo.descricao === undefined ? null : limparTexto(corpo.descricao, LETRAS_NA_DESCRICAO),
        p_fundo: fundo,
        p_trocar_foto: corpo.foto !== undefined,
        p_avatar: avatar,
        p_foto: foto,
        p_imagem: imagem
      })
      return c.json({ ok: true })
    })

    /** Só as versões até a 0.20.0 e a escolha do primeiro nome usam esta. */
    app.put('/nome', async (c) => {
      const corpo: any = await c.req.json().catch(() => null)
      const nome = limpar(corpo?.nome, 32)
      if (!nome) return c.json({ erro: 'Digite um nome.' }, 400)
      await banco('escolher_nome', { p_eu: (await c.get('conta')()).id, p_nome: nome })
      return c.json({ ok: true })
    })

    /** Liga mais um login à conta. A sessão nova substitui a antiga, que pode ser só da Steam. */
    app.post('/logins', async (c) => {
      const corpo: any = await c.req.json().catch(() => null)
      const login = this.lerCodigo(corpo)
      if (!login) return c.json({ erro: 'O login venceu. Tente de novo.' }, 400)
      const { provedor, identidade } = login
      const { id } = await c.get('conta')()
      const daSteam = provedor === 'steam' ? await this.#perfilDaSteam(identidade.sujeito) : null
      const resultado = await banco('ligar_login', {
        p_eu: id,
        p_provedor: provedor,
        p_sujeito: identidade.sujeito,
        p_rotulo: daSteam?.nome ?? identidade.rotulo,
        p_juntar: corpo.juntar === true
      })
      const recusa = RECUSAS_LIGAR[resultado]
      if (recusa) return c.json(recusa, 409)
      // A outra conta também pode ter trazido a Steam.
      const { steamId } = (await this.abrir({ pessoa: id })) ?? {}
      const novo = daSteam ?? (steamId ? await perfil(steamId).catch(() => null) : null)
      if (novo) await banco('atualizar_perfil', { p_eu: id, p_nome: novo.nome, p_avatar: novo.avatar })
      return c.json({ token: this.criarSessao(id) })
    })

    app.delete('/logins/:provedor', async (c) => {
      const { id } = await c.get('conta')()
      const desligado = await banco('desligar_login', { p_eu: id, p_provedor: c.req.param('provedor') })
      if (!desligado) return c.json({ erro: 'Este é o seu único login. Ligue outro antes de desligar.' }, 409)
      return c.json({ token: this.criarSessao(id) })
    })

    return app
  }
}
