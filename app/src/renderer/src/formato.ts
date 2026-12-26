import type { Provedor, JogoNaTela, Modo } from '../../compartilhado/api'
import { idioma, localidade, t } from '../../compartilhado/idioma'

/** Lojas de onde vêm os jogos. Os adicionados pela pessoa não têm uma. */
export const NOMES_DOS_LOGINS: Record<Provedor, string> = {
  steam: 'Steam',
  google: 'Google',
  epic: 'Epic Games',
  email: t('e-mail')
}

export const NOMES_DAS_LOJAS: Partial<Record<JogoNaTela['origem'], string>> = {
  steam: 'Steam',
  epic: 'Epic',
  gog: 'GOG',
  battlenet: 'Battle.net'
}

export const NOMES_DOS_MODOS: Record<Modo, string> = {
  visivel: t('Aparecer online'),
  'sem-jogo': t('Online, sem mostrar o jogo'),
  invisivel: t('Ficar invisível')
}

export function formatarTempo(segundos: number): string {
  const minutos = Math.floor(segundos / 60)
  if (minutos < 1) return t('Menos de 1 min')
  if (minutos < 60) return t('{minutos} min', { minutos })
  return `${Math.floor(minutos / 60).toLocaleString(localidade())} h`
}

const inicioDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

export function formatarUltimaVez(iso: string | null, agora = new Date()): string {
  if (!iso) return t('Nunca jogado')
  const data = new Date(iso)
  const dias = Math.round((inicioDoDia(agora) - inicioDoDia(data)) / 86_400_000)
  if (dias <= 0) return t('Jogado hoje')
  if (dias === 1) return t('Jogado ontem')
  if (dias < 7) return t('Jogado há {dias} dias', { dias })
  return t('Jogado em {data}', { data: data.toLocaleDateString(localidade()) })
}

/** Dia e hora de um backup: "hoje às 21:10". */
export function formatarMomento(iso: string, agora = new Date()): string {
  const data = new Date(iso)
  const hora = data.toLocaleTimeString(localidade(), { hour: '2-digit', minute: '2-digit' })
  const dias = Math.round((inicioDoDia(agora) - inicioDoDia(data)) / 86_400_000)
  const dia = dias === 0 ? t('hoje') : dias === 1 ? t('ontem') : data.toLocaleDateString(localidade())
  return t('{dia} às {hora}', { dia, hora })
}

export function formatarTamanho(bytes: number): string {
  const unidades = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(Math.floor(Math.log2(Math.max(bytes, 1)) / 10), unidades.length - 1)
  return `${(bytes / 1024 ** i).toLocaleString(localidade(), { maximumFractionDigits: i < 2 ? 0 : 1 })} ${unidades[i]}`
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
  `${n.toLocaleString(localidade())} ${n === 1 ? um : varios}`

export const formatarPreco = (centavos: number, moeda = 'BRL') =>
  (centavos / 100).toLocaleString(localidade(), { style: 'currency', currency: moeda })

/** Lê o que a pessoa digitou, como `89,90` ou `R$ 1.200`. É `null` se não for um preço. */
export function lerPreco(texto: string): number | null {
  const digitado = texto.replace(/[R$\s]/gi, '')
  // Em inglês, o ponto separa os centavos, e a vírgula, os milhares.
  const limpo = idioma() === 'en' && /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(digitado) ? digitado.replaceAll(',', '') : digitado
  if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$|^\d+\.\d{1,2}$/.test(limpo)) return null
  const emReais = /\.\d{1,2}$/.test(limpo) ? limpo : limpo.replaceAll('.', '').replace(',', '.')
  return Math.round(Number(emReais) * 100)
}

export const formatarRaridade = (porcentagem: number) =>
  `${porcentagem.toLocaleString(localidade(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`

/** Texto sem acentos nem maiúsculas, para a busca. */
export const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export function iniciais(nome: string): string {
  return nome
    .split(/\s+/)
    .map((palavra) => /[\p{L}\p{N}]/u.exec(palavra)?.[0].toLocaleUpperCase(localidade()))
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
