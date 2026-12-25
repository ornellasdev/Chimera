import {
  MENSAGENS_POR_VEZ,
  type CanalNaTela,
  type MensagemNaTela,
  type MensagemNova,
  type PessoaNaTela,
  type ReacaoNaTela,
  type Resultado,
  type ResultadoEnvio,
  type ResultadoMensagens
} from '../../compartilhado/api'
import { localidade, t } from '../../compartilhado/idioma'

/** Depois desta pausa, a hora aparece de novo. */
const PAUSA_MS = 10 * 60_000

/** Onde as mensagens estão: a conversa com um amigo ou um canal de um servidor. */
export interface Lugar {
  id: string
  /** Que tipo de mensagem é esta, para denunciar uma. */
  tipo: 'conversa' | 'canal'
  /** Nome da lista de mensagens, para o leitor de tela. */
  titulo: string
  /** Nome do campo de escrever. */
  campo: string
  /** O texto do campo vazio. */
  convite: string
  /** Quem escreveu as mensagens sem autor. */
  outro: PessoaNaTela
  /** O que acontece ao apagar uma mensagem. */
  aoApagar: string
  apagaTodas: boolean
  ler(antes?: number): Promise<ResultadoMensagens>
  enviar(mensagem: MensagemNova, chave: string): Promise<ResultadoEnvio>
  marcarLida(ate: number): Promise<Resultado>
  apagar(id: number): Promise<Resultado>
  reagir(id: number, emoji: string, por: boolean): Promise<Resultado>
  /** Só em um canal, para quem cuida do servidor. */
  fixar?(id: number, fixada: boolean): Promise<Resultado>
  /** Avisa quando as mensagens mudam. Devolve a função que cancela o aviso. */
  ouvir(avisar: () => void): () => void
}

const ALGUEM: PessoaNaTela = { id: '', nome: t('Alguém'), avatar: null }

export const conversaCom = ({ id, nome, avatar, verificacao }: PessoaNaTela): Lugar => ({
  id,
  tipo: 'conversa',
  titulo: t('Conversa com {nome}', { nome }),
  campo: t('Mensagem para {nome}', { nome }),
  convite: t('Conversar com {nome}', { nome }),
  outro: { id, nome, avatar, verificacao },
  aoApagar: t('Ela some para você e para {nome}.', { nome }),
  apagaTodas: false,
  ler: (antes) => window.kymera.lerConversa(id, antes),
  enviar: (mensagem, chave) => window.kymera.enviarMensagem(id, mensagem, chave),
  marcarLida: (ate) => window.kymera.marcarLida(id, ate),
  apagar: (mensagem) => window.kymera.apagarMensagem(mensagem),
  reagir: (mensagem, emoji, por) => window.kymera.reagirNaConversa(mensagem, emoji, por),
  ouvir: (avisar) => window.kymera.aoMudarConversas(avisar)
})

export const mensagensDoCanal = (canal: Pick<CanalNaTela, 'id' | 'nome' | 'tipo'>, cuida: boolean): Lugar => ({
  id: `canal:${canal.id}`,
  tipo: 'canal',
  titulo: t('Mensagens de {nome}', { nome: canal.nome }),
  campo: t('Mensagem em {nome}', { nome: canal.nome }),
  convite: canal.tipo === 'voz' ? t('Enviar mensagem') : t('Conversar em #{nome}', { nome: canal.nome }),
  outro: ALGUEM,
  aoApagar: t('Ela some para todos do servidor.'),
  apagaTodas: cuida,
  ler: (antes) => window.kymera.servidores.lerCanal(canal.id, antes),
  enviar: (mensagem, chave) => window.kymera.servidores.enviarNoCanal(canal.id, mensagem, chave),
  marcarLida: (ate) => window.kymera.servidores.marcarCanalLido(canal.id, ate),
  apagar: (mensagem) => window.kymera.servidores.apagarDoCanal(canal.id, mensagem),
  reagir: (mensagem, emoji, por) => window.kymera.servidores.reagirNoCanal(canal.id, mensagem, emoji, por),
  ...(cuida && { fixar: (mensagem, fixada) => window.kymera.servidores.fixarNoCanal(canal.id, mensagem, fixada) }),
  ouvir: (avisar) => window.kymera.aoMudarCanal((mudou) => mudou === canal.id && avisar())
})

export interface Historico {
  mensagens: MensagemNaTela[]
  /** Há mensagens mais antigas no servidor. */
  temAntigas: boolean
}

/** Troca o fim do histórico pelas mensagens mais novas, para as apagadas também sumirem. */
export function receberNovas(antes: Historico | null, novas: MensagemNaTela[]): Historico {
  const primeira = novas[0]
  // Menos que o máximo quer dizer que a conversa inteira veio.
  if (!antes || !primeira || novas.length < MENSAGENS_POR_VEZ) {
    return { mensagens: novas, temAntigas: novas.length === MENSAGENS_POR_VEZ }
  }
  const antigas = antes.mensagens.filter((m) => m.id < primeira.id)
  // Se nada se repete, faltam mensagens no meio, e as antigas são buscadas de novo quando a pessoa subir.
  if (antigas.length === antes.mensagens.length) return { mensagens: novas, temAntigas: true }
  return {
    mensagens: [...antigas, ...novas],
    temAntigas: antigas.length > 0 ? antes.temAntigas : true
  }
}

export function receberAntigas(antes: Historico, antigas: MensagemNaTela[]): Historico {
  const primeira = antes.mensagens[0]
  return {
    mensagens: [...antigas.filter((m) => !primeira || m.id < primeira.id), ...antes.mensagens],
    temAntigas: antigas.length === MENSAGENS_POR_VEZ
  }
}

const dia = (iso: string) => new Date(iso).toDateString()

/** Dia, quando ele muda, e se a mensagem começa um bloco com a própria hora. */
export function separar(anterior: MensagemNaTela | undefined, mensagem: MensagemNaTela) {
  const novoDia = !anterior || dia(anterior.em) !== dia(mensagem.em)
  const pausa = !anterior || Date.parse(mensagem.em) - Date.parse(anterior.em) > PAUSA_MS
  return { novoDia, novoBloco: novoDia || pausa || anterior.minha !== mensagem.minha || anterior.autor?.id !== mensagem.autor?.id }
}

export function formatarDia(iso: string, agora = new Date()): string {
  const ontem = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 1)
  if (dia(iso) === agora.toDateString()) return t('Hoje')
  if (dia(iso) === ontem.toDateString()) return t('Ontem')
  const data = new Date(iso)
  const ano = data.getFullYear() === agora.getFullYear() ? undefined : 'numeric'
  return data.toLocaleDateString(localidade(), { weekday: 'long', day: 'numeric', month: 'long', year: ano })
}

const CORES_DOS_NOMES = ['#d98cff', '#7bf3bb', '#5cc8ff', '#ffb35c', '#ff8fb0', '#f0d264', '#9fb4ff', '#7fe3e3']

/** Cada pessoa tem sempre a mesma cor. */
export function corDoNome(id: string): string {
  let soma = 0
  for (const letra of id) soma = (soma * 31 + letra.charCodeAt(0)) >>> 0
  return CORES_DOS_NOMES[soma % CORES_DOS_NOMES.length]!
}

/** Põe ou tira a reação antes de o servidor responder. */
export function mudarReacao(reacoes: ReacaoNaTela[], emoji: string, por: boolean, eu: string): ReacaoNaTela[] {
  const antes = reacoes.find((r) => r.emoji === emoji)
  if ((antes?.minha ?? false) === por) return reacoes
  if (!antes) return [...reacoes, { emoji, quantas: 1, minha: true, nomes: [eu] }]
  const depois = { ...antes, minha: por, quantas: antes.quantas + (por ? 1 : -1), nomes: por ? [...antes.nomes, eu] : antes.nomes.filter((n) => n !== eu) }
  return reacoes.map((r) => (r === antes ? depois : r)).filter((r) => r.quantas > 0)
}

export const formatarHora = (iso: string) =>
  new Date(iso).toLocaleTimeString(localidade(), { hour: '2-digit', minute: '2-digit' })
