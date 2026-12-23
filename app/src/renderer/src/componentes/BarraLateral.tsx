import { Compass, MessageSquareMore, Plus, Settings } from 'lucide-react'
import { Novas } from './ListaAmigos'

interface Props {
  tela: string
  /** Mensagens que a pessoa ainda não leu. */
  novas: number
  abrirSocial: () => void
  abrirServidores: () => void
  abrirConfiguracoes: () => void
}

/** Os servidores da pessoa vão ficar entre as conversas e o botão de criar. */
export function BarraLateral({ tela, novas, abrirSocial, abrirServidores, abrirConfiguracoes }: Props) {
  return (
    <aside className="lateral" aria-label="Servidores">
      <button
        type="button"
        className="icone"
        title="Conversas"
        aria-current={tela === 'social' ? 'page' : undefined}
        onClick={abrirSocial}
      >
        <MessageSquareMore aria-hidden size={26} />
        <span className="so-leitor">Conversas</span>
        <Novas quantas={novas} />
      </button>
      <hr />
      <button type="button" className="redondo" aria-label="Criar servidor" title="Criar servidor" onClick={abrirServidores}>
        <Plus aria-hidden size={22} />
      </button>
      <button type="button" className="redondo" aria-label="Explorar servidores" title="Explorar servidores" onClick={abrirServidores}>
        <Compass aria-hidden size={22} />
      </button>
      <button
        type="button"
        className="icone"
        aria-label="Configurações"
        title="Configurações"
        aria-current={tela === 'configuracoes' ? 'page' : undefined}
        onClick={abrirConfiguracoes}
      >
        <Settings aria-hidden size={25} />
      </button>
    </aside>
  )
}
