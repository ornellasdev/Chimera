import { ChevronsLeft, ChevronsRight, Headphones, Mic, VolumeX, Users } from 'lucide-react'
import { Vazio } from './Vazio'

interface Props {
  fechado: boolean
  aoAlternar: () => void
}

/** Espaço dos amigos, dos grupos e da voz. Nada aqui é inventado enquanto eles não existem. */
export function PainelAmigos({ fechado, aoAlternar }: Props) {
  const Seta = fechado ? ChevronsLeft : ChevronsRight
  const botao = (
    <button
      type="button"
      className="icone"
      aria-label={fechado ? 'Mostrar amigos' : 'Esconder amigos'}
      aria-expanded={!fechado}
      title={fechado ? 'Mostrar amigos' : 'Esconder amigos'}
      onClick={aoAlternar}
    >
      <Seta aria-hidden size={20} />
    </button>
  )
  if (fechado) return <aside className="amigos fechado">{botao}</aside>
  return (
    <aside className="amigos" aria-labelledby="titulo-amigos">
      <header>
        <h2 id="titulo-amigos">Amigos</h2>
        {botao}
      </header>
      <Vazio
        icone={Users}
        titulo="Nenhum amigo ainda"
        texto="Adicionar amigos chega na próxima etapa do Kymera."
      />
      <section>
        <h2>Grupos</h2>
        <p>Você ainda não está em nenhum grupo.</p>
      </section>
      <footer>
        <VolumeX aria-hidden size={20} />
        <p>
          <strong>Voz desconectada</strong>
          Nenhuma sala aberta
        </p>
        <Mic aria-hidden size={20} />
        <Headphones aria-hidden size={20} />
      </footer>
    </aside>
  )
}
