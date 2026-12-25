import type { Provedor, JogoNaTela, Modo } from '../../compartilhado/api'

/** Lojas de onde vêm os jogos. Os adicionados pela pessoa não têm uma. */
export const NOMES_DOS_LOGINS: Record<Provedor, string> = {
  steam: 'Steam',
  google: 'Google',
  epic: 'Epic Games',
  email: 'e-mail'
}

export const NOMES_DAS_LOJAS: Partial<Record<JogoNaTela['origem'], string>> = {
  steam: 'Steam',
  epic: 'Epic',
  gog: 'GOG'
}

export const NOMES_DOS_MODOS: Record<Modo, string> = {
  visivel: 'Aparecer online',
  'sem-jogo': 'Online, sem mostrar o jogo',
  invisivel: 'Ficar invisível'
}

export function formatarTempo(segundos: number): string {
  const minutos = Math.floor(segundos / 60)
  if (minutos < 1) return 'Menos de 1 min'
  if (minutos < 60) return `${minutos} min`
  return `${Math.floor(minutos / 60).toLocaleString('pt-BR')} h`
}

const inicioDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

export function formatarUltimaVez(iso: string | null, agora = new Date()): string {
  if (!iso) return 'Nunca jogado'
  const data = new Date(iso)
  const dias = Math.round((inicioDoDia(agora) - inicioDoDia(data)) / 86_400_000)
  if (dias <= 0) return 'Jogado hoje'
  if (dias === 1) return 'Jogado ontem'
  if (dias < 7) return `Jogado há ${dias} dias`
  return `Jogado em ${data.toLocaleDateString('pt-BR')}`
}

/** Dia e hora de um backup: "hoje às 21:10". */
export function formatarMomento(iso: string, agora = new Date()): string {
  const data = new Date(iso)
  const hora = data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  const dias = Math.round((inicioDoDia(agora) - inicioDoDia(data)) / 86_400_000)
  const dia = dias === 0 ? 'hoje' : dias === 1 ? 'ontem' : data.toLocaleDateString('pt-BR')
  return `${dia} às ${hora}`
}

export function formatarTamanho(bytes: number): string {
  const unidades = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(Math.floor(Math.log2(Math.max(bytes, 1)) / 10), unidades.length - 1)
  return `${(bytes / 1024 ** i).toLocaleString('pt-BR', { maximumFractionDigits: i < 2 ? 0 : 1 })} ${unidades[i]}`
}

/** Quanto falta para um download terminar. */
export function formatarFalta(segundos: number): string {
  if (segundos < 60) return 'falta menos de 1 min'
  const minutos = Math.round(segundos / 60)
  if (minutos < 60) return `faltam ${minutos} min`
  const horas = Math.floor(minutos / 60)
  if (horas < 24) return `faltam ${horas} h ${minutos % 60} min`
  return 'falta mais de um dia'
}

/** Tempo e última vez. A Steam pode demorar a gravar o tempo, então zero fica de fora. */
export function formatarUso(jogo: Pick<JogoNaTela, 'origem' | 'segundosJogados' | 'ultimaVez'>) {
  const ultima = formatarUltimaVez(jogo.ultimaVez)
  const mostrarTempo = jogo.segundosJogados > 0 || (jogo.ultimaVez && jogo.origem !== 'steam')
  return mostrarTempo ? `${formatarTempo(jogo.segundosJogados)} · ${ultima}` : ultima
}

/** O que cabe embaixo da capa: as horas ou, sem elas, a última vez. */
export const formatarResumo = (jogo: Pick<JogoNaTela, 'segundosJogados' | 'ultimaVez'>) =>
  jogo.segundosJogados >= 60 ? formatarTempo(jogo.segundosJogados) : formatarUltimaVez(jogo.ultimaVez)

export const contar = (n: number, um: string, varios: string) =>
  `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`

export const formatarPreco = (centavos: number, moeda = 'BRL') =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: moeda })

/** Lê o que a pessoa digitou, como `89,90` ou `R$ 1.200`. É `null` se não for um preço. */
export function lerPreco(texto: string): number | null {
  const limpo = texto.replace(/[R$\s]/gi, '')
  if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$|^\d+\.\d{1,2}$/.test(limpo)) return null
  const emReais = /\.\d{1,2}$/.test(limpo) ? limpo : limpo.replaceAll('.', '').replace(',', '.')
  return Math.round(Number(emReais) * 100)
}

export const formatarRaridade = (porcentagem: number) =>
  `${porcentagem.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`

/** Texto sem acentos nem maiúsculas, para a busca. */
export const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export function iniciais(nome: string): string {
  return nome
    .split(/\s+/)
    .map((palavra) => /[\p{L}\p{N}]/u.exec(palavra)?.[0].toLocaleUpperCase('pt-BR'))
    .filter(Boolean)
    .slice(0, 2)
    .join('')
}

/** Cor estável por jogo, usada enquanto não há capa. */
export function matiz(id: string): number {
  let soma = 0
  for (const letra of id) soma = (soma * 31 + letra.charCodeAt(0)) % 360
  return soma
}
