import { Search, SearchX } from 'lucide-react'
import { useDeferredValue, useMemo, useState } from 'react'
import type { JogoNaTela } from '@app/compartilhado/api'
import { Vazio } from '@app/renderer/src/componentes/Vazio'
import { ForaDaBiblioteca, type JogoDeFora } from '@app/renderer/src/componentes/jogo/ForaDaBiblioteca'
import { contar } from '@app/renderer/src/formato'
import { escolherJogos, passaNoFiltro, type Filtro, type Ordem } from '@app/renderer/src/jogos'
import { Cabecalho } from '../Cabecalho'
import { Cartao } from '../Cartao'
import { JogosDoCelular } from '../JogosDoCelular'
import type { Motor } from '../motor/motor'
import { t } from '@app/compartilhado/idioma'

const FILTROS: { id: Filtro; nome: string }[] = [
  { id: 'todos', nome: t('Todos') },
  { id: 'favoritos', nome: t('Favoritos') },
  { id: 'nunca-jogados', nome: t('Nunca jogados') },
  { id: 'completos', nome: '100%' }
]

interface Props {
  motor: Motor
  jogos: JogoNaTela[]
  aoAbrir: (id: string) => void
  aoAbrirDaLoja: (jogo: JogoDeFora) => void
  aoFalhar: (erro: string) => void
  aoAtualizar: () => Promise<void>
}

export function Biblioteca({ motor, jogos, aoAbrir, aoAbrirDaLoja, aoFalhar, aoAtualizar }: Props) {
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [ordem, setOrdem] = useState<Ordem>('recentes')
  // A digitação não espera a lista, que pode ter centenas de capas.
  const termo = useDeferredValue(busca)
  const visiveis = useMemo(() => escolherJogos(jogos, termo, filtro, ordem), [jogos, termo, filtro, ordem])
  return (
    <>
      <Cabecalho titulo={t('Biblioteca')} detalhe={contar(jogos.length, t('jogo'), t('jogos'))} aoAtualizar={aoAtualizar} />
      <JogosDoCelular motor={motor} aoFalhar={aoFalhar} />
      <div className="ferramentas">
        <label className="busca">
          <Search aria-hidden size={20} />
          <input
            type="search"
            enterKeyHint="search"
            placeholder={t('Buscar jogos')}
            aria-label={t('Buscar jogos')}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        </label>
        <select aria-label={t('Ordenar por')} value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
          <option value="recentes">{t('Recentes')}</option>
          <option value="nome">{t('Nome')}</option>
          <option value="tempo">{t('Mais jogados')}</option>
        </select>
      </div>
      <div className="filtros" role="group" aria-label={t('Filtros')}>
        {FILTROS.map(({ id, nome }) => (
          <button key={id} type="button" aria-pressed={filtro === id} onClick={() => setFiltro(id)}>
            {nome} <span>{jogos.filter((j) => passaNoFiltro(j, id)).length}</span>
          </button>
        ))}
      </div>
      {visiveis.length === 0 ? (
        <Vazio icone={SearchX} titulo={t('Nenhum jogo encontrado')} texto={t('Tente outro nome ou filtro.')} />
      ) : (
        <ul className="grade">
          {visiveis.map((jogo) => (
            <Cartao key={jogo.id} jogo={jogo} aoAbrir={aoAbrir} />
          ))}
        </ul>
      )}
      <ForaDaBiblioteca busca={termo} jogos={jogos} aoAbrir={aoAbrirDaLoja} />
    </>
  )
}
