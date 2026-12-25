import { t } from '../../../compartilhado/idioma'
export const SOBRE_O_ALPHA = t('O Kymera está em Alpha: ainda em construção, com partes que podem falhar ou mudar.')

/** Ao lado do nome do Kymera, para ninguém estranhar o que ainda não está pronto. */
export function SeloAlpha() {
  return (
    <span className="alpha" title={SOBRE_O_ALPHA}>
      Alpha
    </span>
  )
}
