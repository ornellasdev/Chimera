import { ChevronsLeft, ChevronsRight, Headphones, LogIn, Mic, UserPlus, Users, VolumeX } from 'lucide-react'
import { useState } from 'react'
import type { AmigosNaTela, ConversaNaTela } from '../../../compartilhado/api'
import { AdicionarAmigo } from './AdicionarAmigo'
import { ListaAmigos } from './ListaAmigos'
import { Vazio } from './Vazio'

interface Props {
  /** `null` para quem não entrou na conta. */
  amigos: AmigosNaTela | null
  conversas: ConversaNaTela[]
  aoConversar: (amigo: string) => void
  abrirPerfil: () => void
  aoFalhar: (erro: string) => void
  fechado: boolean
  aoAlternar: () => void
}

/** Amigos, e o espaço dos grupos e da voz. Nada aqui é inventado enquanto eles não existem. */
export function PainelAmigos(props: Props) {
  const { amigos, conversas, aoConversar, abrirPerfil, aoFalhar, fechado, aoAlternar } = props
  const [adicionando, setAdicionando] = useState(false)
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
        {amigos && (
          <button
            type="button"
            className="icone"
            aria-label="Adicionar amigo"
            title="Adicionar amigo"
            onClick={() => setAdicionando(true)}
          >
            <UserPlus aria-hidden size={22} />
          </button>
        )}
        {botao}
      </header>
      {amigos ? (
        <ListaAmigos amigos={amigos} conversas={conversas} aoConversar={aoConversar} aoFalhar={aoFalhar} />
      ) : (
        <Vazio icone={Users} titulo="Seus amigos ficam aqui" texto="Entre na sua conta para adicionar alguém.">
          <div className="acoes">
            <button type="button" className="secundario" onClick={abrirPerfil}>
              <LogIn aria-hidden size={18} />
              Ir para o perfil
            </button>
          </div>
        </Vazio>
      )}
      {amigos && adicionando && (
        <AdicionarAmigo codigo={amigos.codigo} aoFechar={() => setAdicionando(false)} />
      )}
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
