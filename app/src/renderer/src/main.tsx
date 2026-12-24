import '@fontsource-variable/figtree'
import './conversas.css'
import './estilo.css'
import './entrada.css'
import './carregando.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
