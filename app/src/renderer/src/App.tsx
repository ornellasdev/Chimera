import { Search, Settings, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { NovidadesNaTela } from '../../compartilhado/api'
import { Avatar } from './componentes/Avatar'
import { DialogoAtualizacao, DialogoNovidades } from './componentes/DialogosVersao'
import type { Filtro, Ordem } from './jogos'
import logo from './logo-pequena.svg'
import { Biblioteca, type Vista } from './telas/Biblioteca'
import { Configuracoes } from './telas/Configuracoes'
import { Inicio } from './telas/Inicio'
import { Jogo } from './telas/Jogo'
import { Perfil } from './telas/Perfil'
import { useAtualizacao } from './useAtualizacao'
import { useConta } from './useConta'
import { useJogos } from './useJogos'

const ABAS = [
  { id: 'inicio', nome: 'Início' },
  { id: 'biblioteca', nome: 'Biblioteca' }
] as const

type Tela = (typeof ABAS)[number]['id'] | 'perfil' | 'configuracoes'

export function App() {
  const [tela, setTela] = useState<Tela>('inicio')
  /** Jogo com a página aberta por cima da tela atual. */
  const [aberto, setAberto] = useState<string | null>(null)
  const [vista, setVista] = useState<Vista>({ busca: '', filtro: 'todos', ordem: 'recentes' })
  const busca = useRef<HTMLInputElement>(null)
  /** Botão que abriu o jogo, para o foco voltar a ele. */
  const origem = useRef<HTMLElement | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const jogos = useJogos()
  const conta = useConta()
  const atualizacao = useAtualizacao()
  const [novidades, setNovidades] = useState<NovidadesNaTela | null>(null)
  /** Aviso que a pessoa deixou para depois. Quando o download termina, há um aviso novo. */
  const [adiado, setAdiado] = useState<string | null>(null)

  useEffect(() => {
    void window.kymera.verNovidades().then((n) => n.mostrar && setNovidades(n))
  }, [])

  const etapa =
    atualizacao?.estado === 'disponivel' || atualizacao?.estado === 'baixando'
      ? 'baixar'
      : atualizacao?.estado === 'pronta' || atualizacao?.estado === 'instalando'
        ? 'instalar'
        : null
  const aviso = etapa && `${etapa} ${atualizacao?.versao}`

  const irPara = (destino: Tela) => {
    setErro(null)
    setAberto(null)
    origem.current = null
    setTela(destino)
  }
  const mudarVista = (mudanca: Partial<Vista>) => setVista((v) => ({ ...v, ...mudanca }))
  const abrirBiblioteca = (filtro: Filtro = 'todos', ordem: Ordem = 'recentes') => {
    setVista({ busca: '', filtro, ordem })
    irPara('biblioteca')
  }
  const abrirJogo = (id: string) => {
    setErro(null)
    origem.current = document.activeElement as HTMLElement | null
    setAberto(id)
  }
  const voltar = useCallback(() => setAberto(null), [])

  // Um jogo removido ou oculto fecha a própria página.
  const jogo = jogos?.find((j) => j.id === aberto)
  useEffect(() => {
    if (aberto && jogos && !jogo) setAberto(null)
  }, [aberto, jogos, jogo])
  useLayoutEffect(() => {
    if (!jogo) origem.current?.focus({ preventScroll: true })
  }, [!jogo])

  useEffect(() => {
    const atalho = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !['f', 'k'].includes(e.key.toLowerCase())) return
      e.preventDefault()
      busca.current?.select()
    }
    window.addEventListener('keydown', atalho)
    return () => window.removeEventListener('keydown', atalho)
  }, [])

  return (
    <div className="app">
      <header className="barra">
        <div className="marca">
          <img src={logo} alt="" />
          <span>
            KYMERA <small>Launcher</small>
          </span>
        </div>
        <nav aria-label="Principal">
          {ABAS.map((aba) => (
            <button
              key={aba.id}
              type="button"
              aria-current={tela === aba.id ? 'page' : undefined}
              onClick={() => irPara(aba.id)}
            >
              {aba.nome}
            </button>
          ))}
        </nav>
        <label className="busca">
          <Search aria-hidden size={18} />
          <input
            ref={busca}
            type="search"
            placeholder="Buscar jogos"
            aria-label="Buscar jogos"
            title="Ctrl + K"
            value={vista.busca}
            onChange={(e) => {
              mudarVista({ busca: e.target.value, ...(tela !== 'biblioteca' && { filtro: 'todos' }) })
              if (tela !== 'biblioteca' || aberto) irPara('biblioteca')
            }}
          />
        </label>
        {conta && (
          <button
            type="button"
            className="conta"
            aria-label="Perfil"
            aria-current={tela === 'perfil' ? 'page' : undefined}
            onClick={() => irPara('perfil')}
          >
            <Avatar key={conta.nome} conta={conta} />
            {conta.nome ?? 'Entrar'}
          </button>
        )}
        <button
          type="button"
          className="icone"
          aria-label="Configurações"
          aria-current={tela === 'configuracoes' ? 'page' : undefined}
          onClick={() => irPara('configuracoes')}
        >
          <Settings aria-hidden size={20} />
        </button>
      </header>
      <main key={tela} hidden={jogo !== undefined}>
        {tela === 'inicio' && jogos && (
          <Inicio
            jogos={jogos}
            abrirBiblioteca={abrirBiblioteca}
            aoAbrir={abrirJogo}
            aoFalhar={setErro}
          />
        )}
        {tela === 'biblioteca' && jogos && (
          <Biblioteca
            jogos={jogos}
            vista={vista}
            aoMudarVista={mudarVista}
            aoAbrir={abrirJogo}
            aoFalhar={setErro}
          />
        )}
        {tela === 'perfil' && jogos && conta && (
          <Perfil
            conta={conta}
            jogos={jogos}
            abrirBiblioteca={abrirBiblioteca}
            aoAbrir={abrirJogo}
            aoFalhar={setErro}
          />
        )}
        {tela === 'configuracoes' && atualizacao && (
          <Configuracoes
            atualizacao={atualizacao}
            abrirAtualizacao={() => setAdiado(null)}
            abrirNovidades={() => void window.kymera.verNovidades().then(setNovidades)}
            aoFalhar={setErro}
          />
        )}
      </main>
      {jogo && (
        <main key={jogo.id}>
          <Jogo jogo={jogo} aoVoltar={voltar} aoFalhar={setErro} />
        </main>
      )}
      {novidades ? (
        <DialogoNovidades
          novidades={novidades}
          aoFechar={() => {
            setNovidades(null)
            void window.kymera.novidadesVistas()
          }}
        />
      ) : (
        atualizacao &&
        aviso &&
        aviso !== adiado && (
          <DialogoAtualizacao atualizacao={atualizacao} aoFechar={() => setAdiado(aviso)} />
        )
      )}
      {erro && (
        <div className="aviso" role="alert">
          <p>{erro}</p>
          <button type="button" className="icone" aria-label="Fechar aviso" onClick={() => setErro(null)}>
            <X aria-hidden size={18} />
          </button>
        </div>
      )}
    </div>
  )
}
