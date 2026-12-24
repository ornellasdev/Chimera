import { useEffect, useState } from 'react'
import type { AnexosNaTela } from '../../compartilhado/api'

/** O que o servidor deixa enviar além do texto. */
export function useAnexos(): AnexosNaTela {
  const [anexos, setAnexos] = useState<AnexosNaTela>({ imagens: false, gifs: false })

  useEffect(() => {
    const cancelar = window.kymera.aoMudarAnexos(setAnexos)
    void window.kymera.anexos.ver().then(setAnexos)
    return cancelar
  }, [])

  return anexos
}
