import { useState, type CSSProperties } from 'react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { matiz } from '../formato'

/** Também serve a um jogo da loja, que não está na biblioteca. */
type Imagens = Pick<JogoNaTela, 'id' | 'nome' | 'capa'>

const cor = (jogo: Imagens) => ({ '--matiz': matiz(jogo.id) }) as CSSProperties

/** Capa em pé. Sem uma imagem, mostra o nome do jogo. */
export function Capa({ jogo }: { jogo: Imagens }) {
  const [falhou, setFalhou] = useState(false)
  return (
    <span className="capa" style={cor(jogo)} aria-hidden>
      {jogo.capa && !falhou ? (
        <img src={jogo.capa} alt="" loading="lazy" onError={() => setFalhou(true)} />
      ) : (
        <span>{jogo.nome}</span>
      )}
    </span>
  )
}

/** Fundo largo. Sem a arte, usa a capa desfocada e, sem ela, só a cor do jogo. */
export function Arte({ jogo }: { jogo: Imagens & Pick<JogoNaTela, 'arte'> }) {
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
