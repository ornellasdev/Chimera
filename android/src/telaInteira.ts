import { SystemBars } from '@capacitor/core'
import { useEffect } from 'react'

/** A mesma medida do estilo do modo teatro com o celular deitado. */
const DEITADO = '(orientation: landscape) and (max-height: 520px)'

/** No modo teatro com o celular deitado, as barras do Android somem. Um deslize da borda as mostra por um instante. */
export function useTelaInteira(emTeatro: boolean): void {
  useEffect(() => {
    if (!emTeatro) return
    const deitado = window.matchMedia(DEITADO)
    const ajustar = () => void (deitado.matches ? SystemBars.hide() : SystemBars.show()).catch(() => {})
    ajustar()
    deitado.addEventListener('change', ajustar)
    return () => {
      deitado.removeEventListener('change', ajustar)
      void SystemBars.show().catch(() => {})
    }
  }, [emTeatro])
}
