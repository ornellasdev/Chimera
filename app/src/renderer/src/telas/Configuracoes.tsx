import { useEffect, useState } from 'react'
import type { AtualizacaoNaTela, InfoApp } from '../../../compartilhado/api'
import { Dialogo } from '../componentes/Dialogo'

const NOMES = { windows: 'Windows', linux: 'Linux', outro: 'Outro' } as const

const SITUACAO: Record<AtualizacaoNaTela['estado'], string> = {
  indisponivel: 'Esta cópia não se atualiza sozinha.',
  parada: 'Ainda não verificado.',
  procurando: 'Procurando…',
  'em-dia': 'Você tem a versão mais recente.',
  disponivel: 'Há uma versão nova.',
  baixando: 'Baixando a versão nova…',
  pronta: 'A versão nova está pronta para instalar.',
  instalando: 'Instalando…'
}

interface Props {
  atualizacao: AtualizacaoNaTela
  abrirAtualizacao: () => void
  abrirNovidades: () => void
  conectada: boolean
  aoFalhar: (erro: string) => void
}

export function Configuracoes(props: Props) {
  const { atualizacao, abrirAtualizacao, abrirNovidades, conectada, aoFalhar } = props
  const [apagando, setApagando] = useState(false)
  const [info, setInfo] = useState<InfoApp | null>(null)

  useEffect(() => {
    void window.kymera.infoApp().then(setInfo)
  }, [])

  const { estado } = atualizacao
  const temNova = estado === 'disponivel' || estado === 'baixando' || estado === 'pronta'

  const procurar = async () => {
    const resultado = await window.kymera.procurarAtualizacao()
    if (!resultado.ok) aoFalhar(resultado.erro)
  }

  return (
    <>
      <header className="cabecalho">
        <h1>Configurações</h1>
      </header>
      <h2>Sobre</h2>
      <dl className="sobre">
        <dt>Versão</dt>
        <dd data-testid="versao">{info?.versao ?? '…'}</dd>
        <dt>Sistema</dt>
        <dd>{info ? NOMES[info.sistema] : '…'}</dd>
        <dt>Atualizações</dt>
        <dd>{SITUACAO[estado]}</dd>
      </dl>
      <div className="botoes">
        {temNova ? (
          <button type="button" className="principal" onClick={abrirAtualizacao}>
            Ver atualização
          </button>
        ) : (
          estado !== 'indisponivel' && (
            <button
              type="button"
              className="secundario"
              disabled={estado === 'procurando' || estado === 'instalando'}
              onClick={procurar}
            >
              Procurar atualizações
            </button>
          )
        )}
        <button type="button" className="secundario" onClick={abrirNovidades}>
          Novidades desta versão
        </button>
      </div>
      {conectada && (
        <>
          <h2>Amigos</h2>
          <p className="nota">
            O servidor do Kymera guarda seu número, nome e foto da Steam, sua lista de amigos, se você
            está online e o jogo aberto. Só amigos que você aceitou veem sua situação e o jogo.
          </p>
          <div className="botoes">
            <button type="button" className="secundario" onClick={() => setApagando(true)}>
              Apagar meus dados
            </button>
          </div>
        </>
      )}
      {apagando && (
        <Dialogo
          titulo="Apagar meus dados?"
          confirmar="Apagar e sair"
          perigo
          aoConfirmar={() => window.kymera.apagarDadosDeAmigos()}
          aoFechar={() => setApagando(false)}
        >
          <p>
            Seus amigos, pedidos e código são apagados do servidor, e você sai da conta. Não dá para
            desfazer. Os jogos e as horas deste computador continuam aqui.
          </p>
        </Dialogo>
      )}
      {info?.linux && (
        <>
          <h2>Jogos no Linux</h2>
          <dl className="sobre">
            <dt>Jogos de Windows</dt>
            <dd>{info.linux.jogosDeWindows ?? 'Instale o umu-launcher ou o Wine'}</dd>
            <dt>Modo de desempenho</dt>
            <dd>{info.linux.modoDesempenho ? 'Ligado durante o jogo' : 'Não disponível'}</dd>
          </dl>
        </>
      )}
    </>
  )
}
