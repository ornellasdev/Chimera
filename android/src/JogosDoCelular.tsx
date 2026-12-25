import { ShoppingBag } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { JogoDaPlayStore } from './motor/celular'
import type { Motor } from './motor/motor'
import { t } from '@app/compartilhado/idioma'

interface Props {
  motor: Motor
  aoFalhar: (erro: string) => void
}

/** Jogos instalados pela Play Store. Tocar abre o jogo. */
export function JogosDoCelular({ motor, aoFalhar }: Props) {
  const [jogos, setJogos] = useState<JogoDaPlayStore[] | null>(null)
  useEffect(() => {
    // Quem volta para o Kymera pode ter instalado ou removido um jogo.
    const olhar = () => {
      if (document.visibilityState === 'visible') void motor.listarJogosDoCelular().then(setJogos)
    }
    olhar()
    document.addEventListener('visibilitychange', olhar)
    return () => document.removeEventListener('visibilitychange', olhar)
  }, [motor])

  if (!jogos) return null
  const fazer = async (acao: ReturnType<Motor['abrirJogoDoCelular']>) => {
    const resultado = await acao
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  return (
    <section className="fileira do-celular" aria-label={t('Neste celular')}>
      <header>
        <h2>{t('Neste celular')}</h2>
      </header>
      <ul>
        {jogos.map(({ pacote, nome, icone }) => (
          <li key={pacote} className="cartao">
            <button type="button" aria-label={t('Jogar {nome}', { nome })} onClick={() => void fazer(motor.abrirJogoDoCelular(pacote))}>
              <img src={icone} alt="" />
              <strong>{nome}</strong>
            </button>
          </li>
        ))}
        <li className="cartao">
          <button type="button" onClick={() => void fazer(motor.abrirPlayStore())}>
            <span className="loja">
              <ShoppingBag aria-hidden size={28} />
            </span>
            <strong>Play Store</strong>
          </button>
        </li>
      </ul>
    </section>
  )
}
