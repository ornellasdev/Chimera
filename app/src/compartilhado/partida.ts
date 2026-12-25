import { localidade, t } from './idioma'
/** Página que abre o Kymera na partida. Dentro do aplicativo, o link vira o cartão dela. */
const LINK = /(?:https:\/\/kymera\.ornsoft\.com\.br|kymera:\/)\/partida\/([A-Z0-9]{8})(?![A-Z0-9])/gi

/** Os códigos das partidas que aparecem em um texto, sem repetir. */
export const partidasNoTexto = (texto: string): string[] => [
  ...new Set([...texto.matchAll(LINK)].map(([, codigo]) => codigo!.toUpperCase()))
]

/** O mesmo jogo tem a mesma chave em qualquer loja. O servidor usa a mesma regra. */
export const chaveDoJogo = (nome: string): string =>
  nome
    .replace(/[™®©]/g, '')
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase() || nome.toLowerCase()

const dia = (data: Date) => new Date(data.getFullYear(), data.getMonth(), data.getDate())

/** “Hoje, 20:30”, no fuso de quem lê. */
export function formatarQuando(iso: string, agora = new Date()): string {
  const data = new Date(iso)
  const hora = data.toLocaleTimeString(localidade(), { hour: '2-digit', minute: '2-digit' })
  const dias = Math.round((dia(data).getTime() - dia(agora).getTime()) / 86_400_000)
  const nome = { [-1]: t('Ontem'), 0: t('Hoje'), 1: t('Amanhã') }[dias]
  if (nome) return `${nome}, ${hora}`
  const semana = data.toLocaleDateString(localidade(), { weekday: 'short' }).replace('.', '')
  return `${semana}, ${data.toLocaleDateString(localidade(), { day: '2-digit', month: '2-digit' })}, ${hora}`
}
