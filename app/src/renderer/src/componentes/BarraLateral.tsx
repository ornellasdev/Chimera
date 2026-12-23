import { Compass, MessageSquareMore, Plus, Settings } from 'lucide-react'
import type { ServidorNaTela } from '../../../compartilhado/api'
import { Novas } from './ListaAmigos'
import { novasDoServidor, SimboloDoServidor } from './Servidores'

interface Props {
  tela: string
  /** Mensagens que a pessoa ainda não leu. */
  novas: number
  abrirSocial: () => void
  servidores: ServidorNaTela[]
  /** Id do servidor aberto. */
  servidor: string | null
  abrirServidor: (id: string) => void
  criarServidor: () => void
  entrarEmServidor: () => void
  abrirConfiguracoes: () => void
}

export function BarraLateral(props: Props) {
  const { tela, novas, abrirSocial, servidores, servidor, abrirServidor, abrirConfiguracoes } = props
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
      <div className="servidores">
        {servidores.map((s) => (
          <button
            key={s.id}
            type="button"
            title={s.nome}
            aria-current={tela === 'servidores' && s.id === servidor ? 'page' : undefined}
            onClick={() => abrirServidor(s.id)}
          >
            <SimboloDoServidor servidor={s} />
            <span className="so-leitor">{s.nome}</span>
            <Novas quantas={novasDoServidor(s)} />
          </button>
        ))}
      </div>
      <button type="button" className="redondo" aria-label="Criar servidor" title="Criar servidor" onClick={props.criarServidor}>
        <Plus aria-hidden size={22} />
      </button>
      <button
        type="button"
        className="redondo"
        aria-label="Entrar com um convite"
        title="Entrar com um convite"
        onClick={props.entrarEmServidor}
      >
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
