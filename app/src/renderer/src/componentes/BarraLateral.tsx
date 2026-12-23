import { Compass, MessageSquareMore, Plus, Settings } from 'lucide-react'

interface Props {
  tela: string
  abrirSocial: () => void
  abrirConfiguracoes: () => void
}

/** Os servidores da pessoa vão ficar entre as conversas e o botão de criar. */
export function BarraLateral({ tela, abrirSocial, abrirConfiguracoes }: Props) {
  return (
    <aside className="lateral" aria-label="Servidores">
      <button type="button" className="icone" aria-label="Conversas" title="Conversas" onClick={abrirSocial}>
        <MessageSquareMore aria-hidden size={26} />
      </button>
      <hr />
      <button type="button" className="redondo" aria-label="Criar servidor" title="Criar servidor" onClick={abrirSocial}>
        <Plus aria-hidden size={22} />
      </button>
      <button type="button" className="redondo" aria-label="Explorar servidores" title="Explorar servidores" onClick={abrirSocial}>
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
