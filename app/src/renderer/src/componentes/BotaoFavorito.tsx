import { Heart } from 'lucide-react'
import type { JogoNaTela } from '../../../compartilhado/api'

interface Props {
  jogo: JogoNaTela
  aoFalhar: (erro: string) => void
}

export function BotaoFavorito({ jogo, aoFalhar }: Props) {
  const trocar = async () => {
    const resultado = await window.kymera.favoritarJogo(jogo.id, !jogo.favorito)
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  return (
    <button
      type="button"
      className="icone favorito"
      aria-label={`Favoritar ${jogo.nome}`}
      aria-pressed={jogo.favorito}
      title={jogo.favorito ? 'Tirar dos favoritos' : 'Favoritar'}
      onClick={trocar}
    >
      <Heart aria-hidden size={18} fill={jogo.favorito ? 'currentColor' : 'none'} />
    </button>
  )
}
