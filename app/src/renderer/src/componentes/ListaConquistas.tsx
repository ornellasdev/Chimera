import { Lock, Trophy } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ConquistaNaTela, JogoNaTela, ResultadoConquistas } from '../../../compartilhado/api'
import { Raridade } from './Conquistas'
import { localidade, t } from '../../../compartilhado/idioma'

/** Feitas primeiro, das mais novas às mais antigas, e as secretas no fim. */
function ordenar(conquistas: ConquistaNaTela[]): ConquistaNaTela[] {
  const grupo = (c: ConquistaNaTela) => (c.feita ? 0 : c.nome !== null ? 1 : 2)
  return [...conquistas].sort(
    (a, b) => grupo(a) - grupo(b) || (b.feitaEm ?? '').localeCompare(a.feitaEm ?? '')
  )
}

export function ListaConquistas({ jogo }: { jogo: JogoNaTela }) {
  // Uma conquista nova pode sair com a página aberta.
  return <ListaDeConquistas chave={`${jogo.id} ${jogo.conquistas?.feitas}`} buscar={() => window.kymera.verConquistas(jogo.id)} />
}

/** A lista é buscada de novo quando a chave muda. */
export function ListaDeConquistas({ chave, buscar }: { chave: string; buscar: () => Promise<ResultadoConquistas> }) {
  const [conquistas, setConquistas] = useState<ConquistaNaTela[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    let atual = true
    setErro(null)
    void buscar().then((resultado) => {
      if (!atual) return
      if (resultado.ok) setConquistas(ordenar(resultado.conquistas))
      else setErro(resultado.erro)
    })
    return () => {
      atual = false
    }
  }, [chave, tentativa])

  if (erro) {
    return (
      <div className="nota" role="alert">
        <p>{erro}</p>
        <button type="button" className="secundario mostrar" onClick={() => setTentativa(tentativa + 1)}>
          {t('Tentar de novo')}
        </button>
      </div>
    )
  }
  if (!conquistas) {
    return (
      <p className="nota" role="status">
        {t('Buscando as conquistas…')}
      </p>
    )
  }
  if (conquistas.length === 0) return <p className="nota">{t('Este jogo não tem conquistas.')}</p>
  return (
    <>
      {conquistas[0]?.fonte === 'kymera' && (
        <p className="nota">
          {t('Estas conquistas são do Kymera e contam o seu tempo neste jogo. Elas não leem os arquivos dele nem aparecem na Steam.')}
        </p>
      )}
      <ul className="conquistas">
        {conquistas.map((c, i) => (
          <li key={i} className={c.feita ? undefined : 'pendente'}>
            <Icone conquista={c} />
            <div>
              <strong>{c.nome ?? t('Conquista secreta')}</strong>
              <p>{c.nome === null ? t('Continue jogando para descobrir.') : c.descricao}</p>
            </div>
            <Raridade valor={c.raridade} />
            <span>
              {c.feitaEm
                ? t('Feita em {data}', { data: new Date(c.feitaEm).toLocaleDateString(localidade()) })
                : c.feita
                  ? t('Feita')
                  : (c.falta ?? t('Falta fazer'))}
            </span>
          </li>
        ))}
      </ul>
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
