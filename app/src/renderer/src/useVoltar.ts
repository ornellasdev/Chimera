import { useEffect } from 'react'

/** Esc e o botão lateral do mouse fecham uma página aberta por cima da tela. */
export function useVoltar(aoVoltar: () => void): void {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) aoVoltar()
    }
    const mouse = (e: MouseEvent) => {
      if (e.button === 3 && !document.querySelector('dialog[open]')) aoVoltar()
    }
    window.addEventListener('keydown', tecla)
    window.addEventListener('mouseup', mouse)
    return () => {
      window.removeEventListener('keydown', tecla)
      window.removeEventListener('mouseup', mouse)
    }
  }, [aoVoltar])
}
