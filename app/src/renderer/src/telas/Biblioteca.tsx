import { Download, Gamepad2, Plus, SearchX } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ExecutavelEscolhido, JogoNaTela } from '../../../compartilhado/api'
import { CartaoJogo } from '../componentes/CartaoJogo'
import { AdicionarJogo, RemoverJogo, RenomearJogo } from '../componentes/DialogosJogo'
import { Vazio } from '../componentes/Vazio'
import { normalizar } from '../formato'

type Ordem = 'recentes' | 'nome' | 'tempo'

type Dialogo =
  | { tipo: 'adicionar'; escolhido: ExecutavelEscolhido }
  | { tipo: 'renomear' | 'remover'; jogo: JogoNaTela }

const COMPARAR: Record<Ordem, (a: JogoNaTela, b: JogoNaTela) => number> = {
  recentes: (a, b) =>
    (b.ultimaVez ?? b.adicionadoEm).localeCompare(a.ultimaVez ?? a.adicionadoEm),
  nome: (a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }),
  tempo: (a, b) => b.segundosJogados - a.segundosJogados
}

interface Props {
  jogos: JogoNaTela[]
  aoFalhar: (erro: string) => void
}

export function Biblioteca({ jogos, aoFalhar }: Props) {
  const [busca, setBusca] = useState('')
  const [ordem, setOrdem] = useState<Ordem>('recentes')
  const [soInstalados, setSoInstalados] = useState(false)
  const [dialogo, setDialogo] = useState<Dialogo | null>(null)

  const visiveis = useMemo(() => {
    const termo = normalizar(busca.trim())
    return jogos
      .filter((j) => (j.instalado || !soInstalados) && normalizar(j.nome).includes(termo))
      .sort(COMPARAR[ordem])
  }, [jogos, busca, ordem, soInstalados])

  const escolher = async () => {
    const escolhido = await window.kymera.escolherExecutavel()
    if (escolhido) setDialogo({ tipo: 'adicionar', escolhido })
  }
  const importar = async () => {
    const resultado = await window.kymera.importarSteam()
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  const fechar = () => setDialogo(null)

  const botoes = (
    <div className="acoes">
      <button type="button" className="secundario" onClick={importar}>
        <Download aria-hidden size={18} />
        Importar da Steam
      </button>
      <button type="button" className="principal" onClick={escolher}>
        <Plus aria-hidden size={18} />
        Adicionar jogo
      </button>
    </div>
  )

  return (
    <>
      <header className="cabecalho">
        <h1>Minha biblioteca</h1>
        <span>{jogos.length === 1 ? '1 jogo' : `${jogos.length} jogos`}</span>
        {jogos.length > 0 && botoes}
      </header>

      {jogos.length === 0 ? (
        <Vazio
          icone={Gamepad2}
          titulo="Sua biblioteca está vazia"
          texto="Traga os jogos instalados da Steam ou escolha o arquivo de um jogo."
        >
          {botoes}
        </Vazio>
      ) : (
        <>
          <div className="filtros">
            <input
              type="search"
              placeholder="Buscar jogos"
              aria-label="Buscar jogos"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
            <select
              aria-label="Ordenar por"
              value={ordem}
              onChange={(e) => setOrdem(e.target.value as Ordem)}
            >
              <option value="recentes">Mais recentes</option>
              <option value="nome">Nome</option>
              <option value="tempo">Mais jogados</option>
            </select>
            {(soInstalados || jogos.some((j) => !j.instalado)) && (
              <label className="marcar">
                <input
                  type="checkbox"
                  checked={soInstalados}
                  onChange={(e) => setSoInstalados(e.target.checked)}
                />
                Só instalados
              </label>
            )}
          </div>
          {visiveis.length === 0 ? (
            <Vazio icone={SearchX} titulo="Nenhum jogo encontrado" texto="Tente outro nome ou filtro." />
          ) : (
            <ul className="grade">
              {visiveis.map((jogo) => (
                <CartaoJogo
                  key={jogo.id}
                  jogo={jogo}
                  aoFalhar={aoFalhar}
                  aoRenomear={() => setDialogo({ tipo: 'renomear', jogo })}
                  aoRemover={() => setDialogo({ tipo: 'remover', jogo })}
                />
              ))}
            </ul>
          )}
        </>
      )}

      {dialogo?.tipo === 'adicionar' && (
        <AdicionarJogo escolhido={dialogo.escolhido} aoFechar={fechar} />
      )}
      {dialogo?.tipo === 'renomear' && <RenomearJogo jogo={dialogo.jogo} aoFechar={fechar} />}
      {dialogo?.tipo === 'remover' && <RemoverJogo jogo={dialogo.jogo} aoFechar={fechar} />}
    </>
  )
}
