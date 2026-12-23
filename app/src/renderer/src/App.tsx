import { Settings, X } from 'lucide-react'
import { useState } from 'react'
import { PainelAmigos } from './componentes/PainelAmigos'
import logo from './logo-pequena.svg'
import { Biblioteca } from './telas/Biblioteca'
import { Configuracoes } from './telas/Configuracoes'
import { Inicio } from './telas/Inicio'
import { Perfil } from './telas/Perfil'
import { useConta } from './useConta'
import { useJogos } from './useJogos'

const ABAS = [
  { id: 'inicio', nome: 'Início' },
  { id: 'biblioteca', nome: 'Biblioteca' },
  { id: 'perfil', nome: 'Perfil' }
] as const

type Tela = (typeof ABAS)[number]['id'] | 'configuracoes'

export function App() {
  const [tela, setTela] = useState<Tela>('inicio')
  const [erro, setErro] = useState<string | null>(null)
  const jogos = useJogos()
  const conta = useConta()

  const irPara = (destino: Tela) => {
    setErro(null)
    setTela(destino)
  }

  return (
    <div className="app">
      <header className="barra">
        <div className="marca">
          <img src={logo} alt="" />
          <span>
            KYMERA <small>Launcher</small>
          </span>
        </div>
        <nav aria-label="Principal">
          {ABAS.map((aba) => (
            <button
              key={aba.id}
              type="button"
              aria-current={tela === aba.id ? 'page' : undefined}
              onClick={() => irPara(aba.id)}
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
          onClick={() => irPara('configuracoes')}
        >
          <Settings aria-hidden size={20} />
        </button>
      </header>
      <main key={tela}>
        {tela === 'inicio' && jogos && (
          <Inicio jogos={jogos} abrirBiblioteca={() => irPara('biblioteca')} aoFalhar={setErro} />
        )}
        {tela === 'biblioteca' && jogos && <Biblioteca jogos={jogos} aoFalhar={setErro} />}
        {tela === 'perfil' && jogos && conta && (
          <Perfil conta={conta} jogos={jogos} aoFalhar={setErro} />
        )}
        {tela === 'configuracoes' && <Configuracoes />}
      </main>
      <PainelAmigos />
      {erro && (
        <div className="aviso" role="alert">
          <p>{erro}</p>
          <button type="button" className="icone" aria-label="Fechar aviso" onClick={() => setErro(null)}>
            <X aria-hidden size={18} />
          </button>
        </div>
      )}
    </div>
  )
}
