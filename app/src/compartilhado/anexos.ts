import { t } from './idioma'
/** Quantas imagens uma mensagem leva, no máximo. */
export const IMAGENS_POR_MENSAGEM = 4
export const BYTES_NA_IMAGEM = 3 * 1024 * 1024
export const BYTES_NA_PREVIA = 256 * 1024

/** O que aparece no lugar da mensagem onde só cabe texto, como a lista de conversas e os avisos. */
export function resumir({ texto, anexo, gif, imagens }: { texto: string; anexo?: 'imagem' | 'gif'; gif?: unknown; imagens?: unknown[] }): string {
  if (texto) return texto
  if (anexo === 'gif' || gif) return 'GIF'
  return anexo === 'imagem' || imagens?.length ? t('Imagem') : ''
}
