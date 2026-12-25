import { Download, Play } from 'lucide-react'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { JogoNaTela } from '../../../compartilhado/api'
import { copiasDeFora, useSaves } from '../useSaves'
import { EscolherSave } from './DialogosDosSaves'
import { t } from '../../../compartilhado/idioma'

interface Props {
  jogo: JogoNaTela
  aoFalhar: (erro: string) => void
}

export function BotaoJogar({ jogo, aoFalhar }: Props) {
  const saves = useSaves()
  const [perguntando, setPerguntando] = useState(false)
  const save = saves?.jogos.find((s) => s.jogo === jogo.id)
  const abrir = async () => {
    const resultado = await window.kymera.abrirJogo(jogo.id)
    if (!resultado.ok) aoFalhar(`${jogo.nome}: ${resultado.erro}`)
  }
  if (!jogo.instalado) {
    return (
      <button
        type="button"
        className="principal instalar"
        aria-label={t('Instalar {nome}', { nome: jogo.nome })}
        onClick={abrir}
      >
        <Download aria-hidden size={16} />
        {t('Instalar')}
      </button>
    )
  }
  return (
    <>
      <button
        type="button"
        className="principal"
        disabled={jogo.rodando}
        aria-label={jogo.rodando ? t('{nome} está aberto', { nome: jogo.nome }) : t('Jogar {nome}', { nome: jogo.nome })}
        // Jogar com o save antigo criaria dois caminhos diferentes para o mesmo jogo.
        onClick={() => (save && copiasDeFora(save).length > 0 ? setPerguntando(true) : void abrir())}
      >
        <Play aria-hidden size={16} fill="currentColor" />
        {jogo.rodando ? t('Jogando') : t('Jogar')}
      </button>
      {perguntando &&
        save &&
        // Fora do cartão, para não herdar o tamanho nem as cores dele.
        createPortal(
          <EscolherSave
            save={save}
            daSteam={jogo.origem === 'steam'}
            aoJogar={abrir}
            aoFechar={() => setPerguntando(false)}
          />,
          document.body
        )}
    </>
  )
}
