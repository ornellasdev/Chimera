import { Settings } from 'lucide-react'
import { useState } from 'react'
import { PainelAmigos } from './componentes/PainelAmigos'
import logo from './logo.svg'
import { Biblioteca } from './telas/Biblioteca'
import { Configuracoes } from './telas/Configuracoes'
import { Inicio } from './telas/Inicio'
import { Perfil } from './telas/Perfil'

const ABAS = [
  { id: 'inicio', nome: 'Início' },
  { id: 'biblioteca', nome: 'Biblioteca' },
  { id: 'perfil', nome: 'Perfil' }
] as const

type Tela = (typeof ABAS)[number]['id'] | 'configuracoes'

export function App() {
  const [tela, setTela] = useState<Tela>('inicio')

  return (
    <div className="app">
      <header className="barra">
        <div className="marca">
          <img src={logo} alt="" />
          <span>CHIMERA</span>
        </div>
        <nav aria-label="Principal">
          {ABAS.map((aba) => (
            <button
              key={aba.id}
              type="button"
              aria-current={tela === aba.id ? 'page' : undefined}
              onClick={() => setTela(aba.id)}
            >
              {aba.nome}
            </button>
          ))}
        </nav>
        <button
          type="button"
          className="icone"
          aria-label="Configurações"
          aria-current={tela === 'configuracoes' ? 'page' : undefined}
          onClick={() => setTela('configuracoes')}
        >
          <Settings aria-hidden size={20} />
        </button>
      </header>
      <main key={tela}>
        {tela === 'inicio' && <Inicio abrirBiblioteca={() => setTela('biblioteca')} />}
        {tela === 'biblioteca' && <Biblioteca />}
        {tela === 'perfil' && <Perfil />}
        {tela === 'configuracoes' && <Configuracoes />}
      </main>
      <PainelAmigos />
    </div>
  )
}
