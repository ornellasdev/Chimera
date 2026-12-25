import { useEffect, useState } from 'react'
import type { JogoNaTela, ListaDaSteam } from '../../../../compartilhado/api'
import { localidade, t } from '../../../../compartilhado/idioma'
import { IconeConquista, Raridade } from '../Conquistas'

/** As conquistas que um jogo de fora da Steam tem nela. Onde o Kymera lê o save, as feitas aparecem sozinhas. */
export function ConquistasDaSteam({ jogo }: { jogo: JogoNaTela }) {
  const [lista, setLista] = useState<ListaDaSteam | null>()
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)
  useEffect(() => {
    let atual = true
    setErro(null)
    void window.kymera.pagina.conquistas(jogo.id).then((resultado) => {
      if (!atual) return
      if (resultado.ok) setLista(resultado.lista)
      else setErro(resultado.erro)
    })
    return () => {
      atual = false
    }
    // Uma conquista nova pode sair com a página aberta.
  }, [jogo.id, jogo.conquistas?.feitas, tentativa])
  if (lista === null) return null
  return (
    <section className="secao" aria-label={t('Conquistas na Steam')}>
      <header>
        <h2>{t('Conquistas na Steam')}</h2>
        {lista && (
          <span>
            {lista.automatica && `${lista.conquistas.filter((c) => c.feita).length} / `}
            {lista.conquistas.length + lista.secretas}
          </span>
        )}
      </header>
      {erro ? (
        <div className="nota" role="alert">
          <p>{erro}</p>
          <button type="button" className="secundario mostrar" onClick={() => setTentativa(tentativa + 1)}>
            {t('Tentar de novo')}
          </button>
        </div>
      ) : !lista ? (
        <p className="nota" role="status">
          {t('Buscando as conquistas…')}
        </p>
      ) : (
        <Lista {...lista} />
      )}
    </section>
  )
}

/** Feitas primeiro, das mais novas às mais antigas. */
const ordenar = (conquistas: ListaDaSteam['conquistas']) =>
  [...conquistas].sort((a, b) => Number(b.feita) - Number(a.feita) || (b.feitaEm ?? '').localeCompare(a.feitaEm ?? ''))

function Lista({ automatica, conquistas, secretas }: ListaDaSteam) {
  if (conquistas.length + secretas === 0) return <p className="nota">{t('Este jogo não tem conquistas na Steam.')}</p>
  return (
    <>
      <p className="nota">
        {automatica
          ? t('O Kymera lê no save deste jogo o que você já fez e libera a conquista sozinho. Ela vale só aqui, e nada muda na Steam.')
          : t('Esta é a lista atual da Steam. O Kymera ainda não sabe ler o save deste jogo, então estas conquistas não são liberadas aqui nem contam no nível.')}
      </p>
      <ul className="conquistas">
        {ordenar(conquistas).map((c, i) => (
          <li key={i} className={automatica && !c.feita ? 'pendente' : undefined}>
            <IconeConquista icone={c.icone} />
            <div>
              <strong>{c.nome}</strong>
              <p>{c.descricao}</p>
            </div>
            <Raridade valor={c.raridade} />
            {automatica && (
              <span>
                {c.feitaEm
                  ? t('Feita em {data}', { data: new Date(c.feitaEm).toLocaleDateString(localidade()) })
                  : c.feita
                    ? t('Feita')
                    : t('Falta fazer')}
              </span>
            )}
          </li>
        ))}
      </ul>
      {secretas > 0 && (
        <p className="nota">
          {secretas === 1 ? t('E mais 1 conquista secreta.') : t('E mais {quantas} conquistas secretas.', { quantas: secretas })}
        </p>
      )}
    </>
  )
}
