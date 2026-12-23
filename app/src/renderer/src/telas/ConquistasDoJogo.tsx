import { ArrowLeft, Lock, Trophy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ConquistaNaTela, JogoNaTela } from '../../../compartilhado/api'

interface Props {
  jogo: JogoNaTela
  aoVoltar: () => void
}

/** Feitas primeiro, das mais novas às mais antigas, e as secretas no fim. */
function ordenar(conquistas: ConquistaNaTela[]): ConquistaNaTela[] {
  const grupo = (c: ConquistaNaTela) => (c.feita ? 0 : c.nome !== null ? 1 : 2)
  return [...conquistas].sort(
    (a, b) => grupo(a) - grupo(b) || (b.feitaEm ?? '').localeCompare(a.feitaEm ?? '')
  )
}

export function ConquistasDoJogo({ jogo, aoVoltar }: Props) {
  const [conquistas, setConquistas] = useState<ConquistaNaTela[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)
  const titulo = useRef<HTMLHeadingElement>(null)

  useEffect(() => titulo.current?.focus(), [])
  useEffect(() => {
    let atual = true
    setErro(null)
    void window.kymera.verConquistas(jogo.id).then((resultado) => {
      if (!atual) return
      if (resultado.ok) setConquistas(ordenar(resultado.conquistas))
      else setErro(resultado.erro)
    })
    return () => {
      atual = false
    }
  }, [jogo.id, tentativa])

  const feitas = conquistas?.filter((c) => c.feita).length ?? 0

  return (
    <>
      <button type="button" className="voltar" onClick={aoVoltar}>
        <ArrowLeft aria-hidden size={18} />
        Voltar ao perfil
      </button>
      <h1 ref={titulo} tabIndex={-1}>
        {jogo.nome}
      </h1>
      {conquistas && conquistas.length > 0 && (
        <p className="nota-conquistas">
          {feitas.toLocaleString('pt-BR')} de {conquistas.length.toLocaleString('pt-BR')} conquistas
        </p>
      )}
      {conquistas?.length === 0 && <p className="nota-conquistas">Este jogo não tem conquistas.</p>}
      {!conquistas && !erro && (
        <p className="nota-conquistas" role="status">
          Buscando as conquistas…
        </p>
      )}
      {erro && (
        <div className="nota-conquistas" role="alert">
          <p>{erro}</p>
          <button type="button" className="secundario mostrar" onClick={() => setTentativa(tentativa + 1)}>
            Tentar de novo
          </button>
        </div>
      )}
      {conquistas && (
        <ul className="conquistas">
          {conquistas.map((c, i) => (
            <li key={i} className={c.feita ? undefined : 'pendente'}>
              <Icone conquista={c} />
              <div>
                <strong>{c.nome ?? 'Conquista secreta'}</strong>
                <p>{c.nome === null ? 'Continue jogando para descobrir.' : c.descricao}</p>
              </div>
              <span>
                {c.feitaEm
                  ? `Feita em ${new Date(c.feitaEm).toLocaleDateString('pt-BR')}`
                  : c.feita
                    ? 'Feita'
                    : 'Falta fazer'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function Icone({ conquista: { icone, nome } }: { conquista: ConquistaNaTela }) {
  const [falhou, setFalhou] = useState(false)
  if (icone && !falhou) return <img src={icone} alt="" loading="lazy" onError={() => setFalhou(true)} />
  const Desenho = nome === null ? Lock : Trophy
  return (
    <span className="sem-icone" aria-hidden>
      <Desenho size={22} />
    </span>
  )
}
