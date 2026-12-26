import { Activity, Bell, ChevronRight, Info, Languages, Mic, Palette, Search, ShieldCheck, UserRound, UserRoundX, Wrench } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { version } from '../../../app/package.json'
import { PARTES_DO_PERFIL, type AtualizacaoNaTela, type ContaNaTela } from '@app/compartilhado/api'
import { IDIOMAS, idioma, t } from '@app/compartilhado/idioma'
import { procurarCategorias, type GrupoDeCategorias } from '@app/renderer/src/categorias'
import { EscolherIdioma } from '@app/renderer/src/componentes/EscolherIdioma'
import { DialogoNome } from '@app/renderer/src/componentes/Entrar'
import { Aparelhos } from '@app/renderer/src/componentes/Aparelhos'
import { FormasDeEntrar, SeusDados } from '@app/renderer/src/componentes/MinhaConta'
import { Dialogo } from '@app/renderer/src/componentes/Dialogo'
import { SOBRE_O_ALPHA } from '@app/renderer/src/componentes/Alpha'
import { AjustesDeProtecao } from '@app/renderer/src/componentes/Protecao'
import { AjustarSons } from '@app/renderer/src/componentes/Sons'
import { SITUACAO } from '@app/renderer/src/telas/Configuracoes'
import { EXPLICACAO_DO_IP, useIpOculto } from '@app/renderer/src/voz/ip'
import { EXPLICACAO_DAS_PARTES, NOMES_DAS_PARTES, TITULO_DAS_PARTES, usePartesEscondidas } from '@app/renderer/src/perfilDoAmigo'
import { useAmigos } from '@app/renderer/src/useAmigos'
import { Cabecalho } from '../Cabecalho'
import { mudarFundo, pretoPuro } from '../fundo'
import type { JogoAbertoNoCelular } from '../motor/celular'
import type { Motor } from '../motor/motor'
import type { CategoriaDoCelular } from '../navegacao'

type ContaAberta = ContaNaTela & { nome: string }

const GRUPOS: GrupoDeCategorias<CategoriaDoCelular>[] = [
  {
    nome: t('Sua conta'),
    categorias: [
      { id: 'conta', nome: t('Conta'), icone: UserRound, partes: [t('Nome'), t('Formas de entrar'), t('Sair')], palavras: t('apagar login e-mail steam google epic') },
      { id: 'privacidade', nome: t('Dados e privacidade'), icone: ShieldCheck, partes: [t('IP nas chamadas'), TITULO_DAS_PARTES, t('Seus dados')], palavras: t('ocultar esconder perfil') },
      { id: 'bloqueios', nome: t('Bloqueios e denúncias'), icone: UserRoundX, partes: [t('Pessoas bloqueadas'), t('Denúncias e decisões')], palavras: t('desbloquear denunciar') },
      { id: 'atividade', nome: t('Atividade'), icone: Activity, partes: [t('Jogo aberto'), t('Música do Spotify')], palavras: t('amigos') }
    ]
  },
  {
    nome: t('Aplicativo'),
    categorias: [
      { id: 'notificacoes', nome: t('Notificações'), icone: Bell, partes: [t('Mensagens novas')], palavras: t('avisos') },
      { id: 'aparencia', nome: t('Aparência'), icone: Palette, partes: [t('Fundo preto puro')], palavras: t('tema amoled bateria') },
      { id: 'voz', nome: t('Voz e vídeo'), icone: Mic, partes: [t('Microfone, som e câmera'), t('Sons do Kymera')], palavras: t('volume efeitos avisos chamada amizade') },
      { id: 'idioma', nome: t('Idioma'), icone: Languages, partes: [IDIOMAS[idioma()]], palavras: 'idioma língua português inglês language english portuguese' }
    ]
  }
]

interface Props {
  motor: Motor
  conta: ContaAberta
  atualizacao: AtualizacaoNaTela | null
  /** Sem ela, mostra a lista de categorias. */
  categoria?: CategoriaDoCelular
  abrirCategoria: (categoria: CategoriaDoCelular) => void
  abrirAtualizacao: () => void
  abrirNovidades: () => void
  abrirAdministracao: () => void
  aoVoltar: () => void
  aoSair: () => void
  aoFalhar: (erro: string) => void
}

const temVersaoNova = (atualizacao: AtualizacaoNaTela | null) => ['disponivel', 'baixando', 'pronta'].includes(atualizacao?.estado ?? '')

export function Configuracoes(props: Props) {
  const { motor, conta, atualizacao, categoria, abrirCategoria, abrirAdministracao, aoVoltar, aoSair, aoFalhar } = props
  const [busca, setBusca] = useState('')
  const grupos: GrupoDeCategorias<CategoriaDoCelular | 'administracao'>[] = [
    ...GRUPOS,
    {
      nome: 'Kymera',
      categorias: [
        {
          id: 'sobre',
          nome: t('Sobre e atualizações'),
          icone: Info,
          partes: [t('Versão {versao} Alpha', { versao: version })],
          palavras: t('novidades histórico procurar'),
          aviso: temVersaoNova(atualizacao) ? t('Nova') : undefined
        },
        ...(conta.administra
          ? [{ id: 'administracao' as const, nome: t('Administração'), icone: Wrench, partes: [t('Contas, assinaturas, servidores e denúncias')] }]
          : [])
      ]
    }
  ]

  if (categoria) {
    return (
      <div className="configuracoes">
        <Cabecalho titulo={grupos.flatMap((g) => g.categorias).find((c) => c.id === categoria)!.nome} aoVoltar={aoVoltar} />
        {categoria === 'conta' && <Conta motor={motor} conta={conta} aoSair={aoSair} aoFalhar={aoFalhar} />}
        {categoria === 'privacidade' && <Privacidade aoFalhar={aoFalhar} />}
        {categoria === 'bloqueios' && (
          <div className="opcao grupo">
            <AjustesDeProtecao />
          </div>
        )}
        {categoria === 'atividade' && (
          <>
            <MostrarJogo motor={motor} />
            <MostrarMusica aoFalhar={aoFalhar} />
          </>
        )}
        {categoria === 'notificacoes' && <AvisarMensagens motor={motor} />}
        {categoria === 'aparencia' && <FundoPreto />}
        {categoria === 'voz' && (
          <>
            <section className="opcao grupo" aria-label={t('Microfone, som e câmera')}>
              <h2>{t('Microfone, som e câmera')}</h2>
              <Aparelhos />
            </section>
            <section className="opcao grupo" aria-label={t('Sons do Kymera')}>
              <h2>{t('Sons do Kymera')}</h2>
              <AjustarSons />
            </section>
          </>
        )}
        {categoria === 'idioma' && (
          <div className="opcao grupo">
            <EscolherIdioma />
          </div>
        )}
        {categoria === 'sobre' && <Sobre {...props} />}
      </div>
    )
  }

  const achados = procurarCategorias(grupos, busca)
  return (
    <div className="configuracoes">
      <Cabecalho titulo={t('Configurações')} aoVoltar={aoVoltar} />
      <label className="busca">
        <Search aria-hidden size={20} />
        <input type="search" aria-label={t('Procurar nas configurações')} placeholder={t('Procurar|busca')} value={busca} onChange={(e) => setBusca(e.target.value)} />
      </label>
      {achados.map(({ nome: grupo, categorias }) => (
        <section key={grupo} className="categorias" aria-label={grupo}>
          <h2>{grupo}</h2>
          {categorias.map(({ id, nome, icone: Icone, partes, aviso }) => (
            <button key={id} type="button" onClick={() => (id === 'administracao' ? abrirAdministracao() : abrirCategoria(id))}>
              <Icone aria-hidden size={22} />
              <span>
                <strong>{nome}</strong>
                <small>{partes.join(' · ')}</small>
              </span>
              {aviso && <em>{aviso}</em>}
              <ChevronRight aria-hidden size={20} />
            </button>
          ))}
        </section>
      ))}
      {achados.length === 0 && <p role="status">{t('Nada encontrado.')}</p>}
    </div>
  )
}

function Conta({ motor, conta, aoSair, aoFalhar }: Pick<Props, 'motor' | 'conta' | 'aoSair' | 'aoFalhar'>) {
  // Só esta tela mostra as formas de entrar que faltam ligar.
  useEffect(() => void motor.buscarProvedores(), [motor])
  const [dialogo, setDialogo] = useState<'nome' | 'sair' | 'apagar' | null>(null)
  const fechar = () => setDialogo(null)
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
    <>
      <div className="opcao">
        <span>
          <strong>{t('Nome')}</strong>
          <small>{conta.nome}</small>
        </span>
        <button type="button" className="secundario" aria-label={t('Mudar nome')} onClick={() => setDialogo('nome')}>
          {t('Mudar')}
        </button>
      </div>
      <section className="opcao grupo" aria-label={t('Formas de entrar')}>
        <h2>{t('Formas de entrar')}</h2>
        <FormasDeEntrar conta={conta} aoFalhar={aoFalhar} />
      </section>
      <div className="opcao">
        <span>
          <strong>{t('Sair da conta')}</strong>
          <small>{t('Seus favoritos ficam guardados neste celular.')}</small>
        </span>
        <button type="button" className="secundario" onClick={() => setDialogo('sair')}>
          {t('Sair')}
        </button>
      </div>
      <div className="opcao">
        <span>
          <strong>{t('Apagar minha conta')}</strong>
          <small>{t('Remove seus dados do servidor do Kymera.')}</small>
        </span>
        <button type="button" className="secundario" onClick={() => setDialogo('apagar')}>
          {t('Apagar')}
        </button>
      </div>
      {dialogo === 'nome' && <DialogoNome atual={conta.nome} aoFechar={fechar} />}
      {dialogo === 'sair' && (
        <Dialogo titulo={t('Sair da conta?')} confirmar={t('Sair')} perigo aoConfirmar={sair} aoFechar={fechar}>
          <p>{t('Seus favoritos ficam guardados neste celular para quando você voltar.')}</p>
        </Dialogo>
      )}
      {dialogo === 'apagar' && (
        <Dialogo titulo={t('Apagar minha conta?')} confirmar={t('Apagar e sair')} perigo aoConfirmar={apagar} aoFechar={fechar}>
          <p>
            {t('Seu nome, suas formas de entrar, seus amigos, pedidos e código são apagados do servidor, também para o computador. Não dá para desfazer.')}
          </p>
        </Dialogo>
      )}
    </>
  )
}

function Privacidade({ aoFalhar }: Pick<Props, 'aoFalhar'>) {
  const [ocultar, setOcultar] = useIpOculto()
  return (
    <>
      <label className="opcao">
        <span>
          <strong>{t('Ocultar meu IP nas chamadas')}</strong>
          <small>{EXPLICACAO_DO_IP}</small>
        </span>
        <input type="checkbox" role="switch" checked={ocultar} onChange={(e) => setOcultar(e.target.checked)} />
      </label>
      <OQueOsAmigosVeem aoFalhar={aoFalhar} />
      <section className="opcao grupo" aria-label={t('Seus dados')}>
        <h2>{t('Seus dados')}</h2>
        <SeusDados />
      </section>
    </>
  )
}

/** Uma chave para cada parte do perfil. */
function OQueOsAmigosVeem({ aoFalhar }: Pick<Props, 'aoFalhar'>) {
  const { escondidas, erro, salvando, buscar, mostrar } = usePartesEscondidas(aoFalhar)
  return (
    <>
      <h2 className="titulo-das-partes">{TITULO_DAS_PARTES}</h2>
      <p className="nota">{EXPLICACAO_DAS_PARTES}</p>
      {erro ? (
        <div className="opcao">
          <span>{erro}</span>
          <button type="button" className="secundario" onClick={() => void buscar()}>
            {t('Tentar de novo')}
          </button>
        </div>
      ) : (
        PARTES_DO_PERFIL.map((parte) => (
          <label key={parte} className="opcao">
            <span>
              <strong>{NOMES_DAS_PARTES[parte].nome}</strong>
              <small>{NOMES_DAS_PARTES[parte].detalhe}</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={escondidas !== null && !escondidas.includes(parte)}
              disabled={escondidas === null || salvando}
              onChange={(e) => void mostrar(parte, e.target.checked)}
            />
          </label>
        ))
      )}
    </>
  )
}

function FundoPreto() {
  const [preto, setPreto] = useState(pretoPuro)
  return (
    <label className="opcao">
      <span>
        <strong>{t('Fundo preto puro')}</strong>
        <small>{t('Gasta menos bateria nas telas AMOLED.')}</small>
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
  )
}

function Sobre({ motor, atualizacao, abrirAtualizacao, abrirNovidades, aoFalhar }: Props) {
  const temNova = temVersaoNova(atualizacao)
  const procurar = async () => {
    const resultado = await motor.procurarAtualizacao()
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  return (
    <div className="opcao">
      <span>
        <strong>{t('Versão {versao} Alpha', { versao: version })}</strong>
        <small>{SOBRE_O_ALPHA}</small>
        <small>{atualizacao && SITUACAO[atualizacao.estado]}</small>
        <button type="button" className="mais" onClick={abrirNovidades}>
          {t('Novidades e histórico')}
        </button>
      </span>
      <button
        type="button"
        className="secundario"
        disabled={atualizacao?.estado === 'procurando' || atualizacao?.estado === 'instalando'}
        onClick={temNova ? abrirAtualizacao : () => void procurar()}
      >
        {temNova ? t('Ver') : t('Procurar')}
      </button>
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
        <strong>{t('Avisar de mensagens novas')}</strong>
        <small>{avisos.permitidos ? t('Ligado, mesmo com o Kymera fechado.') : t('Desligado nas configurações do Android.')}</small>
      </span>
      <button type="button" className="secundario" aria-label={t('Mudar os avisos de mensagens')} onClick={() => void motor.configurarAvisos()}>
        {t('Mudar')}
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
    ? t('O Spotify ainda não avisou nada. Toque uma música e confira se a opção de avisar outros aplicativos está ligada nele.')
    : musica.mostrar && musica.escondida
      ? t('Você está invisível no computador, então os amigos não veem.')
      : t('Seus amigos veem o nome da música e o artista enquanto ela toca no Spotify.')
  return (
    <>
      <label className="opcao">
        <span>
          <strong>{t('Mostrar a música do Spotify')}</strong>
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
          titulo={t('Ligue também no Spotify')}
          confirmar={t('Mostrar a música')}
          aoConfirmar={() => window.kymera.mostrarMusica(true)}
          aoFechar={() => setExplicando(false)}
        >
          <p>
            {t('O Spotify só conta a música a outros aplicativos se você deixar. Nas configurações dele, procure em Reprodução a opção “Device Broadcast Status”, que pode aparecer traduzida, e ligue. A música aparece a partir da próxima que tocar.')}
          </p>
          <p>
            {t('O Kymera não entra na sua conta do Spotify e não vê suas playlists nem o que você já ouviu. Um aviso discreto fica nas notificações enquanto a opção está ligada.')}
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
      return { ok: false as const, erro: t('Não foi possível abrir as configurações do Android.') }
    }
  }
  if (!jogo) return null
  const ligado = jogo.ligado && jogo.permitido
  return (
    <>
      <label className="opcao">
        <span>
          <strong>{t('Mostrar o jogo aberto no celular')}</strong>
          <small>
            {ligado && jogo.invisivel
              ? t('Você está invisível no computador, então os amigos não veem.')
              : t('Seus amigos veem o nome do jogo da Play Store enquanto você joga.')}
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
          titulo={t('Permitir o acesso ao uso')}
          confirmar={t('Abrir configurações')}
          aoConfirmar={pedirAcesso}
          aoFechar={() => setExplicando(false)}
        >
          <p>
            {t('O Android só diz qual jogo está aberto a quem tem o acesso ao uso. Na próxima tela, escolha o Kymera e permita.')}
          </p>
          <p>
            {t('O Kymera envia só o nome de jogos da Play Store, e nunca o de outros aplicativos. Um aviso discreto fica nas notificações enquanto a opção está ligada.')}
          </p>
        </Dialogo>
      )}
    </>
  )
}
