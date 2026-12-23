import { ExternalLink } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { JogoNaTela, SobreOJogo } from '@app/compartilhado/api'
import { BotaoFavorito } from '@app/renderer/src/componentes/BotaoFavorito'
import { Arte } from '@app/renderer/src/componentes/Imagens'
import { ListaConquistas } from '@app/renderer/src/componentes/ListaConquistas'
import { Progresso } from '@app/renderer/src/componentes/Progresso'
import { DadosDoJogo } from '@app/renderer/src/telas/Inicio'
import { Cabecalho } from '../Cabecalho'

interface Props {
  jogo: JogoNaTela
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
}

export function Jogo({ jogo, aoVoltar, aoFalhar }: Props) {
  const { conquistas } = jogo
  const [sobre, setSobre] = useState<SobreOJogo | null>(null)
  useEffect(() => void window.kymera.verSobre(jogo.id).then(setSobre), [jogo.id])
  const abrir = async () => {
    const resultado = await window.kymera.abrirJogo(jogo.id)
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  return (
    <article className="jogo">
      <Arte jogo={jogo} />
      <Cabecalho titulo={jogo.nome} aoVoltar={aoVoltar} />
      <div>
        <DadosDoJogo jogo={jogo} />
        <div className="acoes">
          <button type="button" className="principal" onClick={abrir}>
            <ExternalLink aria-hidden size={18} />
            Abrir na Steam
          </button>
          <BotaoFavorito jogo={jogo} aoFalhar={aoFalhar} />
        </div>
        {sobre && (
          <section className="secao">
            <h2>Sobre o jogo</h2>
            <p>{sobre.descricao}</p>
            <p className="nota">
              {[sobre.desenvolvedora, sobre.lancadoEm && new Date(sobre.lancadoEm).getFullYear()]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </section>
        )}
      </div>
      {conquistas && (
        <section className="secao">
          <header>
            <h2>Conquistas</h2>
            <Progresso {...conquistas} />
            <span>{Math.floor((conquistas.feitas / conquistas.total) * 100)}%</span>
          </header>
          <ListaConquistas jogo={jogo} />
        </section>
      )}
    </article>
  )
}
