import './idioma'
import '@fontsource-variable/figtree'
import './conversas.css'
import './sala.css'
import './estilo.css'
import './entrada.css'
import './atualizar.css'
import './perfil.css'
import './carregando.css'
import './saves.css'
import './retro.css'
import './administracao.css'
import './protecao.css'
import './verificado.css'
import './jogo.css'
import './adicionar.css'
import './partidas.css'
import './mini-perfil.css'
import './configuracoes.css'
import './ajustes-do-overlay.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
