import { Activity } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { atividades, type ConquistaComJogo } from '../colecao'
import { contar } from '../formato'
import { IconeConquista } from './Conquistas'
import { Capa } from './Imagens'
import { Vazio } from './Vazio'
import { localidade, t } from '../../../compartilhado/idioma'

const POR_VEZ = 30
const ICONES = 6

interface Props {
  jogos: JogoNaTela[]
  colecao: ConquistaComJogo[]
  aoAbrir: (id: string) => void
}

export function ListaAtividade({ jogos, colecao, aoAbrir }: Props) {
  const [quantas, setQuantas] = useState(POR_VEZ)
  const lista = useMemo(() => atividades(jogos, colecao), [jogos, colecao])
  if (lista.length === 0) {
    return (
      <Vazio icone={Activity} titulo={t('Nada por aqui ainda')} texto={t('Jogue algo para começar o seu histórico.')} />
    )
  }
  return (
    <section className="secao larga" aria-label={t('Atividade')}>
      <ul className="atividade">
        {lista.slice(0, quantas).map(({ dia, jogo, conquistas }) => (
          <li key={`${dia} ${jogo.id}`}>
            <Capa jogo={jogo} />
            <button type="button" onClick={() => aoAbrir(jogo.id)}>
              <strong>{jogo.nome}</strong>
              <span>
                {conquistas.length > 0 ? contar(conquistas.length, t('conquista'), t('conquistas')) : t('Jogou')}
              </span>
            </button>
            {conquistas.slice(0, ICONES).map((c, i) => (
              <span key={i} className="icone-conquista" title={c.nome}>
                <IconeConquista icone={c.icone} />
              </span>
            ))}
            <time dateTime={dia}>{new Date(`${dia}T12:00`).toLocaleDateString(localidade())}</time>
          </li>
        ))}
      </ul>
      {lista.length > quantas && (
        <button type="button" className="secundario mostrar" onClick={() => setQuantas(quantas + POR_VEZ)}>
          {t('Mostrar mais')}
        </button>
      )}
    </section>
  )
}
