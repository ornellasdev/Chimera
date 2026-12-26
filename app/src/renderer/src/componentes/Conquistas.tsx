import { Gem, LoaderCircle, Trophy } from 'lucide-react'
import { useState } from 'react'
import { maisNovas, maisRaras, type ConquistaComJogo } from '../colecao'
import { formatarRaridade } from '../formato'
import { useCarregamento } from '../useCarregamento'
import { Vazio } from './Vazio'
import { t } from '../../../compartilhado/idioma'

const POR_VEZ = 50

export function IconeConquista({ icone }: { icone: string | null }) {
  const [falhou, setFalhou] = useState(false)
  if (icone && !falhou) return <img src={icone} alt="" loading="lazy" onError={() => setFalhou(true)} />
  return (
    <span className="sem-icone" aria-hidden>
      <Trophy size={22} />
    </span>
  )
}

export function Raridade({ valor }: { valor: number | null }) {
  if (valor === null) return null
  const texto = formatarRaridade(valor)
  return (
    <span className="raridade" title={t('{texto} dos jogadores têm esta conquista', { texto })}>
      <Gem aria-hidden size={17} />
      {texto}
    </span>
  )
}

interface Props {
  conquistas: ConquistaComJogo[]
  aoAbrir: (id: string) => void
}

/** Sem `aoAbrir`, como no perfil de um amigo, as conquistas não levam ao jogo. */
export function ListaVitrine({ conquistas, aoAbrir }: Pick<Props, 'conquistas'> & Partial<Props>) {
  return (
    <ul className="vitrine">
      {conquistas.map((c, i) => (
        <li key={`${c.jogo.id} ${c.nome} ${i}`}>
          <IconeConquista icone={c.icone} />
          {aoAbrir ? (
            <button type="button" title={c.descricao ?? undefined} onClick={() => aoAbrir(c.jogo.id)}>
              <strong>{c.nome}</strong>
              <span>{c.jogo.nome}</span>
            </button>
          ) : (
            <div className="conquista-do-amigo">
              <strong>{c.nome}</strong>
              <span>{c.jogo.nome}</span>
            </div>
          )}
          <Raridade valor={c.raridade} />
        </li>
      ))}
    </ul>
  )
}

/** Todas as conquistas feitas, com a ordem à escolha da pessoa. */
export function TodasAsConquistas({ conquistas, aoAbrir }: Props) {
  const [ordem, setOrdem] = useState<'raras' | 'novas'>('raras')
  const [quantas, setQuantas] = useState(POR_VEZ)
  const carregamento = useCarregamento()
  if (conquistas.length === 0 && carregamento) {
    return (
      <Vazio
        icone={LoaderCircle}
        titulo={t('Carregando suas conquistas')}
        texto={t('As primeiras aparecem em alguns segundos.')}
      />
    )
  }
  if (conquistas.length === 0) {
    return (
      <Vazio
        icone={Trophy}
        titulo={t('Nenhuma conquista ainda')}
        texto={t('As conquistas da Steam aparecem aos poucos depois que você a liga à sua conta. Nos jogos de fora dela, jogue para ganhar as do Kymera.')}
      />
    )
  }
  const lista = ordem === 'raras' ? maisRaras(conquistas) : maisNovas(conquistas)
  return (
    <section className="secao larga">
      <header>
        <h2>{t('Suas conquistas')}</h2>
        <select
          aria-label={t('Ordenar conquistas por')}
          value={ordem}
          onChange={(e) => {
            setOrdem(e.target.value as typeof ordem)
            setQuantas(POR_VEZ)
          }}
        >
          <option value="raras">{t('Mais raras')}</option>
          <option value="novas">{t('Mais recentes')}</option>
        </select>
      </header>
      <ListaVitrine conquistas={lista.slice(0, quantas)} aoAbrir={aoAbrir} />
      {lista.length > quantas && (
        <button type="button" className="secundario mostrar" onClick={() => setQuantas(quantas + POR_VEZ)}>
          {t('Mostrar mais')}
        </button>
      )}
    </section>
  )
}
