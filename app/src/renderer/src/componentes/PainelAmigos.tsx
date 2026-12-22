import { Users } from 'lucide-react'
import { Vazio } from './Vazio'

export function PainelAmigos() {
  return (
    <aside className="amigos" aria-labelledby="titulo-amigos">
      <h2 id="titulo-amigos">Amigos</h2>
      <Vazio
        icone={Users}
        titulo="Nenhum amigo ainda"
        texto="Quando as contas chegarem, você verá aqui quem está jogando."
      />
    </aside>
  )
}
