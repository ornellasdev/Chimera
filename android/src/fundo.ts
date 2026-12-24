const CHAVE = 'fundo'

/** Nas telas AMOLED, o ponto preto fica apagado e não gasta bateria. É o fundo inicial. */
export const pretoPuro = () => localStorage.getItem(CHAVE) !== 'grafite'

export function aplicarFundo(): void {
  document.documentElement.dataset.fundo = pretoPuro() ? 'preto' : 'grafite'
}

export function mudarFundo(preto: boolean): void {
  if (preto) localStorage.removeItem(CHAVE)
  else localStorage.setItem(CHAVE, 'grafite')
  aplicarFundo()
}
