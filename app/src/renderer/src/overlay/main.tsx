import '../idioma'
import '@fontsource-variable/figtree'
import './overlay.css'
import '../verificado.css'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { EstadoDoOverlay } from '../../../compartilhado/overlay'
import { Fixo } from './Fixo'
import { Painel } from './Painel'

const Janela = location.hash === '#painel' ? Painel : Fixo

function Pagina() {
  const [estado, setEstado] = useState<EstadoDoOverlay | null>(null)
  useEffect(() => {
    const cancelar = window.overlay.aoReceberEstado(setEstado)
    window.overlay.pedir({ tipo: 'pronto' })
    return cancelar
  }, [])
  return estado && <Janela estado={estado} />
}

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <Pagina />
  </StrictMode>
)
