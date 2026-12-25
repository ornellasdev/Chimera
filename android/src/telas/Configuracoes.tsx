import { useCallback, useEffect, useRef, useState } from 'react'
import { version } from '../../../app/package.json'
import type { AtualizacaoNaTela, ContaNaTela } from '@app/compartilhado/api'
import { DialogoNome } from '@app/renderer/src/componentes/Entrar'
import { Aparelhos } from '@app/renderer/src/componentes/Aparelhos'
import { FormasDeEntrar } from '@app/renderer/src/componentes/MinhaConta'
import { Dialogo } from '@app/renderer/src/componentes/Dialogo'
import { SOBRE_O_ALPHA } from '@app/renderer/src/componentes/Alpha'
import { AjustesDeProtecao } from '@app/renderer/src/componentes/Protecao'
import { AjustarSons } from '@app/renderer/src/componentes/Sons'
import { SITUACAO } from '@app/renderer/src/telas/Configuracoes'
import { EXPLICACAO_DO_IP, useIpOculto } from '@app/renderer/src/voz/ip'
import { useAmigos } from '@app/renderer/src/useAmigos'
import { Cabecalho } from '../Cabecalho'
import { mudarFundo, pretoPuro } from '../fundo'
import type { JogoAbertoNoCelular } from '../motor/celular'
import type { Motor } from '../motor/motor'

interface Props {
  motor: Motor
  conta: ContaNaTela & { nome: string }
  atualizacao: AtualizacaoNaTela | null
  abrirAtualizacao: () => void
  abrirNovidades: () => void
  abrirAdministracao: () => void
  aoVoltar: () => void
  aoSair: () => void
  aoFalhar: (erro: string) => void
}

export function Configuracoes(props: Props) {
  const { motor, conta, atualizacao, abrirAtualizacao, abrirNovidades, abrirAdministracao, aoVoltar, aoSair, aoFalhar } = props
  // Só esta tela mostra as formas de entrar que faltam ligar.
  useEffect(() => void motor.buscarProvedores(), [motor])
  const [preto, setPreto] = useState(pretoPuro)
  const [ocultar, setOcultar] = useIpOculto()
  const [dialogo, setDialogo] = useState<'nome' | 'sair' | 'apagar' | null>(null)
  const fechar = () => setDialogo(null)
  const temVersao = ['disponivel', 'baixando', 'pronta'].includes(atualizacao?.estado ?? '')
  const procurar = async () => {
    const resultado = await motor.procurarAtualizacao()
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  const sair = async () => {
    await window.kymera.sair()
    aoSair()
    return { ok: true as const }
  }
  const apagar = async () => {
    const resultado = await window.kymera.apagarDadosDeAmigos()
    if (resultado.ok) aoSair()
    return resultado
  }
  return (
    <div className="configuracoes">
      <Cabecalho titulo="Configurações" aoVoltar={aoVoltar} />
      {conta.administra && (
        <div className="opcao">
          <span>
            <strong>Administração</strong>
            <small>Contas, assinaturas, servidores e denúncias do Kymera.</small>
          </span>
          <button type="button" className="secundario" aria-label="Abrir a administração" onClick={abrirAdministracao}>
            Abrir
          </button>
        </div>
      )}
      <label className="opcao">
        <span>
          <strong>Fundo preto puro</strong>
          <small>Gasta menos bateria nas telas AMOLED.</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={preto}
          onChange={(e) => {
            mudarFundo(e.target.checked)
            setPreto(e.target.checked)
          }}
        />
      </label>
      <AvisarMensagens motor={motor} />
      <MostrarJogo motor={motor} />
      <MostrarMusica aoFalhar={aoFalhar} />
      <label className="opcao">
        <span>
          <strong>Ocultar meu IP nas chamadas</strong>
          <small>{EXPLICACAO_DO_IP}</small>
        </span>
        <input type="checkbox" role="switch" checked={ocultar} onChange={(e) => setOcultar(e.target.checked)} />
      </label>
      <section className="opcao grupo" aria-label="Microfone, som e câmera">
        <h2>Microfone, som e câmera</h2>
        <Aparelhos />
      </section>
      <section className="opcao grupo" aria-label="Sons da chamada">
        <h2>Sons da chamada</h2>
        <AjustarSons />
      </section>
      <section className="opcao grupo" aria-label="Bloqueios e denúncias">
        <h2>Bloqueios e denúncias</h2>
        <AjustesDeProtecao />
      </section>
      <div className="opcao">
        <span>
          <strong>Conta</strong>
          <small>{conta.nome}</small>
        </span>
        <button type="button" className="secundario" aria-label="Mudar nome" onClick={() => setDialogo('nome')}>
          Mudar
        </button>
        <button type="button" className="secundario" onClick={() => setDialogo('sair')}>
          Sair
        </button>
      </div>
      <section className="opcao grupo" aria-label="Formas de entrar">
        <h2>Formas de entrar</h2>
        <FormasDeEntrar conta={conta} aoFalhar={aoFalhar} />
      </section>
      <div className="opcao">
        <span>
          <strong>Versão {version} Alpha</strong>
          <small>{SOBRE_O_ALPHA}</small>
          <small>{atualizacao && SITUACAO[atualizacao.estado]}</small>
          <button type="button" className="mais" onClick={abrirNovidades}>
            Novidades e histórico
          </button>
        </span>
        <button
          type="button"
          className="secundario"
          disabled={atualizacao?.estado === 'procurando' || atualizacao?.estado === 'instalando'}
          onClick={temVersao ? abrirAtualizacao : () => void procurar()}
        >
          {temVersao ? 'Ver' : 'Procurar'}
        </button>
      </div>
      <div className="opcao">
        <span>
          <strong>Apagar minha conta</strong>
          <small>Remove seus dados do servidor do Kymera.</small>
        </span>
        <button type="button" className="secundario" onClick={() => setDialogo('apagar')}>
          Apagar
        </button>
      </div>
      {dialogo === 'nome' && <DialogoNome atual={conta.nome} aoFechar={fechar} />}
      {dialogo === 'sair' && (
        <Dialogo titulo="Sair da conta?" confirmar="Sair" perigo aoConfirmar={sair} aoFechar={fechar}>
          <p>Seus favoritos ficam guardados neste celular para quando você voltar.</p>
        </Dialogo>
      )}
      {dialogo === 'apagar' && (
        <Dialogo titulo="Apagar minha conta?" confirmar="Apagar e sair" perigo aoConfirmar={apagar} aoFechar={fechar}>
          <p>
            Seu nome, suas formas de entrar, seus amigos, pedidos e código são apagados do servidor, também
            para o computador. Não dá para desfazer.
          </p>
        </Dialogo>
      )}
    </div>
  )
}

function AvisarMensagens({ motor }: { motor: Motor }) {
  const [avisos, setAvisos] = useState<{ permitidos: boolean } | null>(null)
  useEffect(() => {
    // A escolha é feita nas configurações do Android, fora do Kymera.
    const olhar = () => void (document.visibilityState === 'visible' && motor.verAvisos().then(setAvisos))
    olhar()
    document.addEventListener('visibilitychange', olhar)
    return () => document.removeEventListener('visibilitychange', olhar)
  }, [motor])
  if (!avisos) return null
  return (
    <div className="opcao">
      <span>
        <strong>Avisar de mensagens novas</strong>
        <small>{avisos.permitidos ? 'Ligado, mesmo com o Kymera fechado.' : 'Desligado nas configurações do Android.'}</small>
      </span>
      <button type="button" className="secundario" aria-label="Mudar os avisos de mensagens" onClick={() => void motor.configurarAvisos()}>
        Mudar
      </button>
    </div>
  )
}

/** Mostra aos amigos a música do Spotify. Começa desligado e depende de uma opção dentro do Spotify. */
function MostrarMusica({ aoFalhar }: { aoFalhar: (erro: string) => void }) {
  const musica = useAmigos()?.musica
  const [explicando, setExplicando] = useState(false)
  if (!musica) return null
  const desligar = async () => {
    const resultado = await window.kymera.mostrarMusica(false)
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  const explicacao = musica.semSinal
    ? 'O Spotify ainda não avisou nada. Toque uma música e confira se a opção de avisar outros aplicativos está ligada nele.'
    : musica.mostrar && musica.escondida
      ? 'Você está invisível no computador, então os amigos não veem.'
      : 'Seus amigos veem o nome da música e o artista enquanto ela toca no Spotify.'
  return (
    <>
      <label className="opcao">
        <span>
          <strong>Mostrar a música do Spotify</strong>
          <small>{explicacao}</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={musica.mostrar}
          onChange={(e) => (e.target.checked ? setExplicando(true) : void desligar())}
        />
      </label>
      {explicando && (
        <Dialogo
          titulo="Ligue também no Spotify"
          confirmar="Mostrar a música"
          aoConfirmar={() => window.kymera.mostrarMusica(true)}
          aoFechar={() => setExplicando(false)}
        >
          <p>
            O Spotify só conta a música a outros aplicativos se você deixar. Nas configurações dele, procure em
            Reprodução a opção “Device Broadcast Status”, que pode aparecer traduzida, e ligue. A música
            aparece a partir da próxima que tocar.
          </p>
          <p>
            O Kymera não entra na sua conta do Spotify e não vê suas playlists nem o que você já ouviu. Um aviso discreto
            fica nas notificações enquanto a opção está ligada.
          </p>
        </Dialogo>
      )}
    </>
  )
}

/** Mostra aos amigos o jogo aberto no celular. Começa desligado e depende de uma permissão do Android. */
function MostrarJogo({ motor }: { motor: Motor }) {
  const [jogo, setJogo] = useState<JogoAbertoNoCelular | null>(null)
  const [explicando, setExplicando] = useState(false)
  const esperandoAcesso = useRef(false)

  const mudar = useCallback(
    async (mostrar: boolean) => {
      await motor.mostrarJogoAberto(mostrar)
      setJogo(await motor.verJogoAberto())
    },
    [motor]
  )
  useEffect(() => {
    // A permissão é dada fora do Kymera, então a volta precisa olhar de novo.
    const olhar = async () => {
      if (document.visibilityState !== 'visible') return
      const atual = await motor.verJogoAberto()
      setJogo(atual)
      if (!esperandoAcesso.current) return
      esperandoAcesso.current = false
      if (atual.permitido) await mudar(true)
    }
    void olhar()
    document.addEventListener('visibilitychange', olhar)
    return () => document.removeEventListener('visibilitychange', olhar)
  }, [motor, mudar])

  const pedirAcesso = async () => {
    try {
      esperandoAcesso.current = true
      await motor.pedirAcessoAoUso()
      return { ok: true as const }
    } catch {
      esperandoAcesso.current = false
      return { ok: false as const, erro: 'Não foi possível abrir as configurações do Android.' }
    }
  }
  if (!jogo) return null
  const ligado = jogo.ligado && jogo.permitido
  return (
    <>
      <label className="opcao">
        <span>
          <strong>Mostrar o jogo aberto no celular</strong>
          <small>
            {ligado && jogo.invisivel
              ? 'Você está invisível no computador, então os amigos não veem.'
              : 'Seus amigos veem o nome do jogo da Play Store enquanto você joga.'}
          </small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={ligado}
          onChange={(e) => {
            if (e.target.checked && !jogo.permitido) setExplicando(true)
            else void mudar(e.target.checked)
          }}
        />
      </label>
      {explicando && (
        <Dialogo
          titulo="Permitir o acesso ao uso"
          confirmar="Abrir configurações"
          aoConfirmar={pedirAcesso}
          aoFechar={() => setExplicando(false)}
        >
          <p>
            O Android só diz qual jogo está aberto a quem tem o acesso ao uso. Na próxima tela, escolha o Kymera e
            permita.
          </p>
          <p>
            O Kymera envia só o nome de jogos da Play Store, e nunca o de outros aplicativos. Um aviso discreto fica nas
            notificações enquanto a opção está ligada.
          </p>
        </Dialogo>
      )}
    </>
  )
}
