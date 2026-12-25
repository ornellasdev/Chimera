/**
 * Lê o valor de agora e recebe os próximos. O Electron pode entregar a resposta da leitura depois de um aviso mais
 * novo, e ela não pode valer por cima dele. Devolve como parar.
 */
export function acompanhar<T>(
  ver: () => Promise<T>,
  ouvir: (avisar: (valor: T) => void) => () => void,
  receber: (valor: T) => void
): () => void {
  let avisado = false
  const cancelar = ouvir((valor) => {
    avisado = true
    receber(valor)
  })
  void ver().then((valor) => {
    if (!avisado) receber(valor)
  })
  return () => {
    avisado = true
    cancelar()
  }
}
