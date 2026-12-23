import { ArrowLeft, EyeOff, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { JogoNaTela, SobreOJogo } from '../../../compartilhado/api'
import { BotaoFavorito } from '../componentes/BotaoFavorito'
import { BotaoJogar } from '../componentes/BotaoJogar'
import { RemoverJogo, RenomearJogo } from '../componentes/DialogosJogo'
import { Arte } from '../componentes/Imagens'
import { ListaConquistas } from '../componentes/ListaConquistas'
import { Progresso } from '../componentes/Progresso'
import { NOMES_DAS_LOJAS } from '../formato'
import { DadosDoJogo } from './Inicio'

interface Props {
  jogo: JogoNaTela
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
}

export function Jogo({ jogo, aoVoltar, aoFalhar }: Props) {
  const [dialogo, setDialogo] = useState<'renomear' | 'remover' | null>(null)
  const titulo = useRef<HTMLHeadingElement>(null)
  const loja = NOMES_DAS_LOJAS[jogo.origem]
  const remover = loja ? 'Ocultar' : 'Remover'
  const { conquistas } = jogo
  const [sobre, setSobre] = useState<SobreOJogo | null>(null)
  useEffect(() => void window.kymera.verSobre(jogo.id).then(setSobre), [jogo.id])

  useEffect(() => titulo.current?.focus(), [])
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) aoVoltar()
    }
    // O botão lateral do mouse também volta.
    const mouse = (e: MouseEvent) => e.button === 3 && aoVoltar()
    window.addEventListener('keydown', tecla)
    window.addEventListener('mouseup', mouse)
    return () => {
      window.removeEventListener('keydown', tecla)
      window.removeEventListener('mouseup', mouse)
    }
  }, [aoVoltar])

  return (
    <>
      <button type="button" className="voltar" onClick={aoVoltar}>
        <ArrowLeft aria-hidden size={18} />
        Voltar
      </button>
      <section className="destaque do-jogo">
        <Arte jogo={jogo} />
        <h1 ref={titulo} tabIndex={-1}>
          {jogo.nome}
        </h1>
        <DadosDoJogo jogo={jogo} />
        <div className="acoes">
          <BotaoJogar jogo={jogo} aoFalhar={aoFalhar} />
          <BotaoFavorito jogo={jogo} aoFalhar={aoFalhar} />
          {!loja && (
            <button
              type="button"
              className="icone"
              aria-label={`Renomear ${jogo.nome}`}
              title="Renomear"
              onClick={() => setDialogo('renomear')}
            >
              <Pencil aria-hidden size={18} />
            </button>
          )}
          <button
            type="button"
            className="icone"
            aria-label={`${remover} ${jogo.nome}`}
            title={jogo.rodando ? 'Feche o jogo antes de remover' : remover}
            disabled={jogo.rodando}
            onClick={() => setDialogo('remover')}
          >
            {loja ? <EyeOff aria-hidden size={18} /> : <Trash2 aria-hidden size={18} />}
          </button>
        </div>
      </section>
      {sobre && <Sobre {...sobre} />}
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
      {dialogo === 'renomear' && <RenomearJogo jogo={jogo} aoFechar={() => setDialogo(null)} />}
      {dialogo === 'remover' && <RemoverJogo jogo={jogo} aoFechar={() => setDialogo(null)} />}
    </>
  )
}

function Sobre({ descricao, desenvolvedora, publicadora, lancadoEm }: SobreOJogo) {
  const ficha = [
    ['Desenvolvedora', desenvolvedora],
    ['Publicadora', publicadora],
    ['Lançamento', lancadoEm && new Date(lancadoEm).toLocaleDateString('pt-BR')]
  ].filter(([, valor]) => valor)
  return (
    <section className="secao sobre-o-jogo">
      <h2>Sobre o jogo</h2>
      <div>
        <p>{descricao}</p>
        <dl>
          {ficha.map(([nome, valor]) => (
            <div key={nome}>
              <dt>{nome}</dt>
              <dd>{valor}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
