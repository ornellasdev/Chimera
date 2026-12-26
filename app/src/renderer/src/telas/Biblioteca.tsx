import {
  Download,
  Gamepad2,
  Heart,
  LayoutGrid,
  Plus,
  SearchX,
  Sparkles,
  Trophy,
  type LucideIcon
} from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { CartaoJogo } from '../componentes/CartaoJogo'
import { AdicionarJogo } from '../componentes/AdicionarJogo'
import { ForaDaBiblioteca, type JogoDeFora } from '../componentes/jogo/ForaDaBiblioteca'
import { IconeLoja } from '../componentes/Loja'
import { Vazio } from '../componentes/Vazio'
import { contar } from '../formato'
import { escolherJogos, passaNoFiltro, type Filtro, type Ordem } from '../jogos'
import { t } from '../../../compartilhado/idioma'

const FILTROS: { id: Filtro; nome: string; icone: LucideIcon }[] = [
  { id: 'todos', nome: t('Todos os jogos'), icone: LayoutGrid },
  { id: 'instalados', nome: t('Instalados'), icone: Download },
  { id: 'favoritos', nome: t('Favoritos'), icone: Heart },
  { id: 'nunca-jogados', nome: t('Nunca jogados'), icone: Sparkles },
  { id: 'completos', nome: t('100% completos'), icone: Trophy }
]
const ORIGENS: { id: JogoNaTela['origem']; nome: string }[] = [
  { id: 'steam', nome: 'Steam' },
  { id: 'epic', nome: 'Epic' },
  { id: 'gog', nome: 'GOG' },
  { id: 'battlenet', nome: 'Battle.net' },
  { id: 'manual', nome: t('Jogos do PC') },
  { id: 'emulador', nome: t('Outro programa') }
]

export interface Vista {
  busca: string
  filtro: Filtro
  ordem: Ordem
}

interface Props {
  jogos: JogoNaTela[]
  vista: Vista
  aoMudarVista: (mudanca: Partial<Vista>) => void
  aoAbrir: (id: string) => void
  aoAbrirDaLoja: (jogo: JogoDeFora) => void
  aoFalhar: (erro: string) => void
}

export function Biblioteca({
  jogos,
  vista,
  aoMudarVista,
  aoAbrir,
  aoAbrirDaLoja,
  aoFalhar
}: Props) {
  const { busca, filtro, ordem } = vista
  const [adicionando, setAdicionando] = useState(false)
  const visiveis = useMemo(
    () => escolherJogos(jogos, busca, filtro, ordem),
    [jogos, busca, filtro, ordem]
  )

  const botoes = (
    <div className="acoes">
      <button type="button" className="principal" onClick={() => setAdicionando(true)}>
        <Plus aria-hidden size={18} />
        {t('Adicionar jogo')}
      </button>
    </div>
  )
  const botaoFiltro = (id: Filtro, nome: string, icone: ReactNode) => (
    <button key={id} type="button" aria-pressed={filtro === id} onClick={() => aoMudarVista({ filtro: id })}>
      {icone}
      {nome}
      <span>{jogos.filter((j) => passaNoFiltro(j, id)).length}</span>
    </button>
  )
  const origens = ORIGENS.filter(({ id }) => jogos.some((j) => j.origem === id))

  return (
    <>
      <header className="cabecalho">
        <h1>{t('Minha biblioteca')}</h1>
        <span>{contar(jogos.length, t('jogo'), t('jogos'))}</span>
        {jogos.length > 0 && botoes}
      </header>

      {jogos.length === 0 ? (
        <Vazio
          icone={Gamepad2}
          titulo={t('Sua biblioteca está vazia')}
          texto={t('Traga os jogos das suas lojas ou deste computador.')}
        >
          {botoes}
        </Vazio>
      ) : (
        <div className="estante">
          <aside className="filtros" aria-label={t('Filtros')}>
            {FILTROS.map(({ id, nome, icone: Icone }) => botaoFiltro(id, nome, <Icone aria-hidden size={18} />))}
            {(origens.length > 1 || origens.some((o) => o.id === filtro)) && (
              <>
                <h2>{t('Origem')}</h2>
                {origens.map(({ id, nome }) => botaoFiltro(id, nome, <IconeLoja origem={id} />))}
              </>
            )}
          </aside>
          <section aria-label={t('Jogos')}>
            <div className="ordem">
              <span role="status">
                {visiveis.length < jogos.length &&
                  contar(visiveis.length, t('resultado'), t('resultados'))}
                {busca.trim() && t(' para “{busca}”', { busca: busca.trim() })}
              </span>
              <select
                aria-label={t('Ordenar por')}
                value={ordem}
                onChange={(e) => aoMudarVista({ ordem: e.target.value as Ordem })}
              >
                <option value="recentes">{t('Mais recentes')}</option>
                <option value="nome">{t('Nome')}</option>
                <option value="tempo">{t('Mais jogados')}</option>
              </select>
            </div>
            {visiveis.length === 0 ? (
              <Vazio icone={SearchX} titulo={t('Nenhum jogo encontrado')} texto={t('Tente outro nome ou filtro.')}>
                <div className="acoes">
                  <button
                    type="button"
                    className="secundario"
                    onClick={() => aoMudarVista({ busca: '', filtro: 'todos' })}
                  >
                    {t('Ver todos os jogos')}
                  </button>
                </div>
              </Vazio>
            ) : (
              <ul className="grade">
                {visiveis.map((jogo) => (
                  <CartaoJogo key={jogo.id} jogo={jogo} aoAbrir={aoAbrir} aoFalhar={aoFalhar} />
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
      <ForaDaBiblioteca busca={busca} jogos={jogos} aoAbrir={aoAbrirDaLoja} />
      {adicionando && <AdicionarJogo jogos={jogos} aoFechar={() => setAdicionando(false)} />}
    </>
  )
}
