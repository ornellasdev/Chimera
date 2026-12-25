import { porNome, tocar, volumesDosSons } from './sons'
import { t } from '../../../compartilhado/idioma'

/** Os efeitos que dá para tocar na sala. O id viaja para os outros aparelhos, então não pode mudar. */
export const EFEITOS = [
  { id: 'palmas', nome: t('Palmas'), emoji: '👏' },
  { id: 'piada', nome: t('Piada'), emoji: '🥁' },
  { id: 'que-pena', nome: t('Que pena'), emoji: '😢' },
  { id: 'buzina', nome: t('Buzina'), emoji: '📣' },
  { id: 'grilos', nome: t('Grilos'), emoji: '🦗' },
  { id: 'suspense', nome: 'Suspense', emoji: '😱' },
  { id: 'vitoria', nome: t('Vitória'), emoji: '🏆' },
  { id: 'fim-de-jogo', nome: t('Fim de jogo'), emoji: '👾' },
  { id: 'moeda', nome: t('Moeda'), emoji: '🪙' },
  { id: 'explosao', nome: t('Explosão'), emoji: '💥' },
  { id: 'laser', nome: 'Laser', emoji: '🔫' },
  { id: 'alarme', nome: t('Alarme'), emoji: '🚨' }
] as const

export type Efeito = (typeof EFEITOS)[number]

const SONS = porNome(import.meta.glob<string>('../../../../../Sons/OGG/efeitos/*.ogg', { eager: true, query: '?url&no-inline', import: 'default' }))

/** O que veio de outro aparelho pode ser um efeito que só uma versão mais nova conhece. */
export const acharEfeito = (id: unknown): Efeito | undefined => EFEITOS.find((e) => e.id === id)

/** Quem baixou o volume de uma pessoa também ouve os efeitos dela mais baixo. */
export const tocarEfeito = ({ id }: Efeito, volumeDaPessoa = 1) => void tocar(SONS[id]!, volumesDosSons().efeitos * volumeDaPessoa)
