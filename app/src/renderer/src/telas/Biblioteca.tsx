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
import type { DownloadNaTela, JogoNaTela } from '../../../compartilhado/api'
import { CartaoJogo } from '../componentes/CartaoJogo'
import { AdicionarJogo } from '../componentes/AdicionarJogo'
import { ForaDaBiblioteca, type JogoDeFora } from '../componentes/jogo/ForaDaBiblioteca'
import { IconeLoja } from '../componentes/Loja'
import { Vazio } from '../componentes/Vazio'
import { contar } from '../formato'
import { escolherJogos, passaNoFiltro, type Filtro, type Ordem } from '../jogos'

const FILTROS: { id: Filtro; nome: string; icone: LucideIcon }[] = [
  { id: 'todos', nome: 'Todos os jogos', icone: LayoutGrid },
  { id: 'instalados', nome: 'Instalados', icone: Download },
  { id: 'favoritos', nome: 'Favoritos', icone: Heart },
  { id: 'nunca-jogados', nome: 'Nunca jogados', icone: Sparkles },
  { id: 'completos', nome: '100% completos', icone: Trophy }
]
const ORIGENS: { id: JogoNaTela['origem']; nome: string }[] = [
  { id: 'steam', nome: 'Steam' },
  { id: 'epic', nome: 'Epic' },
  { id: 'gog', nome: 'GOG' },
  { id: 'emulador', nome: 'Emuladores' },
  { id: 'recomp', nome: 'Recomps' },
  { id: 'manual', nome: 'Jogos do PC' }
]

export interface Vista {
  busca: string
  filtro: Filtro
  ordem: Ordem
}

interface Props {
  jogos: JogoNaTela[]
  downloads: DownloadNaTela[]
  abrirDownloads: () => void
  vista: Vista
  aoMudarVista: (mudanca: Partial<Vista>) => void
  aoAbrir: (id: string) => void
  aoAbrirDaLoja: (jogo: JogoDeFora) => void
  aoFalhar: (erro: string) => void
}

export function Biblioteca({
  jogos,
  downloads,
  abrirDownloads,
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

  const baixando = downloads.filter((d) => d.estado === 'baixando' || d.estado === 'conferindo').length
  const botoes = (
    <div className="acoes">
      {downloads.length > 0 && (
        <button type="button" className="secundario" onClick={abrirDownloads}>
          <Download aria-hidden size={18} />
          Downloads
          {baixando > 0 && (
            <span className="quantos">
              {baixando}
              <span className="so-leitor"> em andamento</span>
            </span>
          )}
        </button>
      )}
      <button type="button" className="principal" onClick={() => setAdicionando(true)}>
        <Plus aria-hidden size={18} />
        Adicionar jogo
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
        <h1>Minha biblioteca</h1>
        <span>{contar(jogos.length, 'jogo', 'jogos')}</span>
        {jogos.length > 0 && botoes}
      </header>

      {jogos.length === 0 ? (
        <Vazio
          icone={Gamepad2}
          titulo="Sua biblioteca está vazia"
          texto="Traga os jogos das suas lojas, deste computador ou de um emulador."
        >
          {botoes}
        </Vazio>
      ) : (
        <div className="estante">
          <aside className="filtros" aria-label="Filtros">
            {FILTROS.map(({ id, nome, icone: Icone }) => botaoFiltro(id, nome, <Icone aria-hidden size={18} />))}
            {(origens.length > 1 || origens.some((o) => o.id === filtro)) && (
              <>
                <h2>Origem</h2>
                {origens.map(({ id, nome }) => botaoFiltro(id, nome, <IconeLoja origem={id} />))}
              </>
            )}
          </aside>
          <section aria-label="Jogos">
            <div className="ordem">
              <span role="status">
                {visiveis.length < jogos.length &&
                  contar(visiveis.length, 'resultado', 'resultados')}
                {busca.trim() && ` para “${busca.trim()}”`}
              </span>
              <select
                aria-label="Ordenar por"
                value={ordem}
                onChange={(e) => aoMudarVista({ ordem: e.target.value as Ordem })}
              >
                <option value="recentes">Mais recentes</option>
                <option value="nome">Nome</option>
                <option value="tempo">Mais jogados</option>
              </select>
            </div>
            {visiveis.length === 0 ? (
              <Vazio icone={SearchX} titulo="Nenhum jogo encontrado" texto="Tente outro nome ou filtro.">
                <div className="acoes">
                  <button
                    type="button"
                    className="secundario"
                    onClick={() => aoMudarVista({ busca: '', filtro: 'todos' })}
                  >
                    Ver todos os jogos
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
      {adicionando && (
        <AdicionarJogo jogos={jogos} aoBaixar={abrirDownloads} aoFechar={() => setAdicionando(false)} />
      )}
    </>
  )
}
