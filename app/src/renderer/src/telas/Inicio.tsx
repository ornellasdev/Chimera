import { Library } from 'lucide-react'

export function Inicio({ abrirBiblioteca }: { abrirBiblioteca: () => void }) {
  return (
    <section className="destaque">
      <h1>Seus jogos, em um só lugar.</h1>
      <p>O último jogo que você abrir aparece aqui, pronto para continuar.</p>
      <button type="button" className="principal" onClick={abrirBiblioteca}>
        <Library aria-hidden size={18} />
        Abrir biblioteca
      </button>
    </section>
  )
}
