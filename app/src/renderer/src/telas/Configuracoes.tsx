import { Layers, Settings } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AtualizacaoNaTela, ContaNaTela, InfoApp, JogoNaTela } from '../../../compartilhado/api'
import { SOBRE_O_ALPHA } from '../componentes/Alpha'
import { Aparelhos } from '../componentes/Aparelhos'
import { MinhaConta } from '../componentes/MinhaConta'
import { AjustesDeProtecao } from '../componentes/Protecao'
import { AjustarSons } from '../componentes/Sons'
import { useAmigos } from '../useAmigos'
import { EXPLICACAO_DO_IP, useIpOculto } from '../voz/ip'
import { AjustesDoOverlay } from './AjustesDoOverlay'

const NOMES = { windows: 'Windows', linux: 'Linux', outro: 'Outro' } as const

export const SITUACAO: Record<AtualizacaoNaTela['estado'], string> = {
  indisponivel: 'Esta cópia não se atualiza sozinha.',
  parada: 'Ainda não verificado.',
  procurando: 'Procurando…',
  'em-dia': 'Você tem a versão mais recente.',
  disponivel: 'Há uma versão nova.',
  baixando: 'Baixando a versão nova…',
  pronta: 'A versão nova está pronta para instalar.',
  instalando: 'Instalando…'
}

const PARTES = [
  { id: 'geral', nome: 'Geral', icone: Settings },
  { id: 'overlay', nome: 'Overlay', icone: Layers }
] as const

interface Props {
  atualizacao: AtualizacaoNaTela
  abrirAtualizacao: () => void
  abrirNovidades: () => void
  conta: ContaNaTela | null
  jogos: JogoNaTela[]
  aoFalhar: (erro: string) => void
}

export function Configuracoes(props: Props) {
  const [parte, setParte] = useState<(typeof PARTES)[number]['id']>('geral')
  return (
    <div className="configuracoes">
      <nav aria-label="Partes das configurações">
        {PARTES.map(({ id, nome, icone: Icone }) => (
          <button key={id} type="button" aria-current={parte === id ? 'true' : undefined} onClick={() => setParte(id)}>
            <Icone aria-hidden size={22} />
            {nome}
          </button>
        ))}
      </nav>
      <div>{parte === 'geral' ? <Geral {...props} /> : <AjustesDoOverlay jogos={props.jogos} aoFalhar={props.aoFalhar} />}</div>
    </div>
  )
}

function Geral(props: Props) {
  const { atualizacao, abrirAtualizacao, abrirNovidades, conta, aoFalhar } = props
  const [info, setInfo] = useState<InfoApp | null>(null)

  useEffect(() => {
    void window.kymera.infoApp().then(setInfo)
  }, [])

  const [ocultar, setOcultar] = useIpOculto()
  const amigos = useAmigos()
  const mostrarMusica = async (mostrar: boolean) => {
    const resultado = await window.kymera.mostrarMusica(mostrar)
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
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
        <dt>Fase</dt>
        <dd>Alpha</dd>
        <dt>Sistema</dt>
        <dd>{info ? NOMES[info.sistema] : '…'}</dd>
        <dt>Atualizações</dt>
        <dd>{SITUACAO[estado]}</dd>
      </dl>
      <p className="nota">{SOBRE_O_ALPHA}</p>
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
          Novidades e histórico
        </button>
      </div>
      {conta && conta.nome !== null && <MinhaConta conta={{ ...conta, nome: conta.nome }} aoFalhar={aoFalhar} />}
      {conta && conta.nome !== null && (
        <>
          <h2>Spotify</h2>
          <label className="com-som">
            <input
              type="checkbox"
              checked={amigos?.musica.mostrar ?? false}
              disabled={!amigos}
              onChange={(e) => void mostrarMusica(e.target.checked)}
            />
            <span>
              Mostrar a música que estou ouvindo
              <small>
                {amigos?.musica.mostrar && amigos.musica.escondida
                  ? 'Você está invisível, então seus amigos não veem a música.'
                  : 'Seus amigos veem o nome da música e o artista enquanto ela toca no aplicativo do Spotify deste computador. Não precisa entrar na sua conta do Spotify.'}
              </small>
            </span>
          </label>
          <h2>Bloqueios e denúncias</h2>
          <AjustesDeProtecao />
          <h2>Microfone, som e câmera</h2>
          <Aparelhos />
          <h2>Sons da chamada</h2>
          <AjustarSons />
          <h2>Privacidade nas chamadas</h2>
          <label className="com-som">
            <input type="checkbox" checked={ocultar} onChange={(e) => setOcultar(e.target.checked)} />
            <span>
              Ocultar meu IP
              <small>{EXPLICACAO_DO_IP}</small>
            </span>
          </label>
        </>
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
