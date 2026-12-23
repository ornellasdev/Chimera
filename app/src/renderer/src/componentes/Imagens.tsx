import { useState, type CSSProperties } from 'react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { iniciais, matiz } from '../formato'

const cor = (jogo: JogoNaTela) => ({ '--matiz': matiz(jogo.id) }) as CSSProperties

/** Capa em pé. Sem uma imagem, mostra as iniciais do jogo. */
export function Capa({ jogo }: { jogo: JogoNaTela }) {
  const [falhou, setFalhou] = useState(false)
  return (
    <span className="capa" style={cor(jogo)} aria-hidden>
      {jogo.capa && !falhou ? (
        <img src={jogo.capa} alt="" loading="lazy" onError={() => setFalhou(true)} />
      ) : (
        iniciais(jogo.nome)
      )}
    </span>
  )
}

/** Fundo largo. Sem a arte, usa a capa desfocada e, sem ela, só a cor do jogo. */
export function Arte({ jogo }: { jogo: JogoNaTela }) {
  const [falhas, setFalhas] = useState<string[]>([])
  const imagem = [jogo.arte, jogo.capa].find((i) => i && !falhas.includes(i))
  return (
    <div className="arte" style={cor(jogo)} aria-hidden>
      {imagem && (
        <img
          key={imagem}
          className={imagem === jogo.arte ? undefined : 'desfocada'}
          src={imagem}
          alt=""
          onError={() => setFalhas([...falhas, imagem])}
        />
      )}
    </div>
  )
}
