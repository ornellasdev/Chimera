import { Download, Play } from 'lucide-react'
import type { JogoNaTela } from '../../../compartilhado/api'

interface Props {
  jogo: JogoNaTela
  aoFalhar: (erro: string) => void
}

export function BotaoJogar({ jogo, aoFalhar }: Props) {
  const abrir = async () => {
    const resultado = await window.kymera.abrirJogo(jogo.id)
    if (!resultado.ok) aoFalhar(`${jogo.nome}: ${resultado.erro}`)
  }
  if (!jogo.instalado) {
    return (
      <button
        type="button"
        className="principal instalar"
        aria-label={`Instalar ${jogo.nome}`}
        onClick={abrir}
      >
        <Download aria-hidden size={16} />
        Instalar
      </button>
    )
  }
  return (
    <button
      type="button"
      className="principal"
      disabled={jogo.rodando}
      aria-label={jogo.rodando ? `${jogo.nome} está aberto` : `Jogar ${jogo.nome}`}
      onClick={abrir}
    >
      <Play aria-hidden size={16} fill="currentColor" />
      {jogo.rodando ? 'Jogando' : 'Jogar'}
    </button>
  )
}
