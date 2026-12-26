import type { AmigoNaTela, PerfilNaTela } from '../../../compartilhado/api'
import { t } from '../../../compartilhado/idioma'
import type { ConquistaComJogo } from '../colecao'
import { formatarTempo } from '../formato'
import type { usePerfilDoAmigo } from '../perfilDoAmigo'
import { ListaVitrine } from './Conquistas'
import { Capa } from './Imagens'

type Resumo = NonNullable<PerfilNaTela['resumo']>

/** Os números do alto. Falta o que o amigo esconde. */
export const numerosDoAmigo = ({ nivel, horas, jogos, conquistas }: Resumo) => ({
  nivel,
  horas,
  jogos,
  conquistas: conquistas?.feitas,
  platinas: conquistas?.platinas
})

const naVitrine = (c: NonNullable<Resumo['vitrine']>[number]): ConquistaComJogo => ({
  ...c,
  descricao: null,
  feitaEm: null,
  jogo: { id: c.jogo, nome: c.jogo, capa: null }
})

interface Props extends ReturnType<typeof usePerfilDoAmigo> {
  amigo: AmigoNaTela
  /** O estilo dos títulos, que muda do computador para o celular. */
  secao: 'fileira' | 'secao'
}

/** Mais jogados e vitrine, ou o motivo de não haver nada. O que falta não deixa um buraco. */
export function CorpoDoPerfilDoAmigo({ amigo, perfil, erro, tentar, secao }: Props) {
  const { nome } = amigo
  if (erro !== null) {
    return (
      <p className="nota" role="alert">
        {erro}{' '}
        <button type="button" className="mais" onClick={tentar}>
          {t('Tentar de novo')}
        </button>
      </p>
    )
  }
  if (!perfil) {
    return (
      <p className="nota" role="status">
        {t('Buscando o perfil…')}
      </p>
    )
  }
  const { resumo } = perfil
  if (!resumo) {
    return <p className="nota">{t('O perfil completo aparece aqui depois que {nome} abrir a versão nova do Kymera.', { nome })}</p>
  }
  if (Object.keys(resumo).length === 0) return <p className="nota">{t('{nome} prefere não mostrar os jogos nem as conquistas.', { nome })}</p>
  const { jogados = [], vitrine = [] } = resumo
  if (jogados.length + vitrine.length === 0) return null
  return (
    <div className="geral">
      {jogados.length > 0 && (
        <section className={secao} aria-label={t('Mais jogados')}>
          <header>
            <h2>{t('Mais jogados')}</h2>
          </header>
          <ul className="jogos-do-amigo">
            {jogados.map((jogo, i) => (
              <li key={i} title={jogo.nome}>
                <Capa jogo={{ id: jogo.nome, nome: jogo.nome, capa: jogo.capa }} />
                <strong>{jogo.nome}</strong>
                {jogo.segundos !== undefined && <small>{formatarTempo(jogo.segundos)}</small>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {vitrine.length > 0 && (
        <section className={secao} aria-label={t('Vitrine de conquistas')}>
          <header>
            <h2>{t('Vitrine de conquistas')}</h2>
          </header>
          <ListaVitrine conquistas={vitrine.map(naVitrine)} />
        </section>
      )}
    </div>
  )
}
