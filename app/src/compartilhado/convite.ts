/** Página que abre o Kymera no convite. O endereço também é entendido dentro do aplicativo. */
const PAGINA = 'https://kymera.ornsoft.com.br/convite/'
const CODIGO = '([A-Z0-9]{4})-?([A-Z0-9]{4})'
const LINK = new RegExp(`(?:https://kymera\\.ornsoft\\.com\\.br|kymera:/)/convite/${CODIGO}(?![A-Z0-9])`, 'gi')

export const linkDoConvite = (codigo: string) => PAGINA + codigo

/** Mostra o código em duas partes, como o código de amigo. */
export const separarCodigo = (codigo: string) => `${codigo.slice(0, 4)}-${codigo.slice(4)}`

/** Os códigos dos links que aparecem em um texto, sem repetir. */
export const convitesNoTexto = (texto: string): string[] => [
  ...new Set([...texto.matchAll(LINK)].map(([, inicio, fim]) => `${inicio}${fim}`.toUpperCase()))
]

/** O código do que a pessoa digitou ou colou: o link, ou só o código, com ou sem o traço. */
export function lerConvite(texto: string): string | null {
  const [doLink] = convitesNoTexto(texto)
  if (doLink) return doLink
  const achado = new RegExp(`^${CODIGO}$`, 'i').exec(texto.trim().replace(/\s/g, '-'))
  return achado && `${achado[1]}${achado[2]}`.toUpperCase()
}
