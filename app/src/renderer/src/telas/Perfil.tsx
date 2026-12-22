import { UserRound } from 'lucide-react'
import { Vazio } from '../componentes/Vazio'

export function Perfil() {
  return (
    <>
      <header className="cabecalho">
        <h1>Perfil</h1>
      </header>
      <Vazio
        icone={UserRound}
        titulo="Você ainda não tem um perfil"
        texto="Suas horas e seus jogos mais jogados aparecem aqui quando houver uma conta."
      />
    </>
  )
}
