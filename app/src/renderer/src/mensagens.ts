import {
  MENSAGENS_POR_VEZ,
  type MensagemNaTela,
  type PessoaNaTela,
  type Resultado,
  type ResultadoEnvio,
  type ResultadoMensagens
} from '../../compartilhado/api'

/** Depois desta pausa, a hora aparece de novo. */
const PAUSA_MS = 10 * 60_000

/** Onde as mensagens estão: a conversa com um amigo ou um canal de um servidor. */
export interface Lugar {
  id: string
  /** Nome da lista de mensagens, para o leitor de tela. */
  titulo: string
  /** Nome do campo de escrever. */
  campo: string
  /** Quem escreveu as mensagens sem autor. */
  nome: string
  /** O que acontece ao apagar uma mensagem. */
  aoApagar: string
  apagaTodas: boolean
  ler(antes?: number): Promise<ResultadoMensagens>
  enviar(texto: string, chave: string): Promise<ResultadoEnvio>
  marcarLida(ate: number): Promise<Resultado>
  apagar(id: number): Promise<Resultado>
  /** Avisa quando as mensagens mudam. Devolve a função que cancela o aviso. */
  ouvir(avisar: () => void): () => void
}

export const conversaCom = ({ id, nome }: PessoaNaTela): Lugar => ({
  id,
  titulo: `Conversa com ${nome}`,
  campo: `Mensagem para ${nome}`,
  nome,
  aoApagar: `Ela some para você e para ${nome}.`,
  apagaTodas: false,
  ler: (antes) => window.kymera.lerConversa(id, antes),
  enviar: (texto, chave) => window.kymera.enviarMensagem(id, texto, chave),
  marcarLida: (ate) => window.kymera.marcarLida(id, ate),
  apagar: (mensagem) => window.kymera.apagarMensagem(mensagem),
  ouvir: (avisar) => window.kymera.aoMudarConversas(avisar)
})

export const mensagensDoCanal = (canal: { id: number; nome: string }, apagaTodas: boolean): Lugar => ({
  id: `canal:${canal.id}`,
  titulo: `Mensagens de ${canal.nome}`,
  campo: `Mensagem em ${canal.nome}`,
  nome: 'Alguém',
  aoApagar: 'Ela some para todos do servidor.',
  apagaTodas,
  ler: (antes) => window.kymera.servidores.lerCanal(canal.id, antes),
  enviar: (texto, chave) => window.kymera.servidores.enviarNoCanal(canal.id, texto, chave),
  marcarLida: (ate) => window.kymera.servidores.marcarCanalLido(canal.id, ate),
  apagar: (mensagem) => window.kymera.servidores.apagarDoCanal(canal.id, mensagem),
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
  if (dia(iso) === agora.toDateString()) return 'Hoje'
  if (dia(iso) === ontem.toDateString()) return 'Ontem'
  const data = new Date(iso)
  const ano = data.getFullYear() === agora.getFullYear() ? undefined : 'numeric'
  return data.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: ano })
}

export const formatarHora = (iso: string) =>
  new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
