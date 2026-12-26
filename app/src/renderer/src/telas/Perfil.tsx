import {
  ArrowRight,
  Clock,
  Gamepad2,
  Gem,
  Pencil,
  Trophy,
  UserPlus,
  UserRound,
  type LucideIcon
} from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import type { AmigosNaTela, ContaNaTela, ConversaNaTela, JogoDoRetro, JogoNaTela } from '../../../compartilhado/api'
import { vitrine, type ConquistaComJogo } from '../colecao'
import { AdicionarAmigo } from '../componentes/AdicionarAmigo'
import { Avatar } from '../componentes/Avatar'
import { BordaNivel } from '../componentes/BordaNivel'
import { NivelCarregando } from '../componentes/Carregando'
import { CartaoJogo } from '../componentes/CartaoJogo'
import { ListaVitrine, TodasAsConquistas } from '../componentes/Conquistas'
import { EditarPerfil } from '../componentes/EditarPerfil'
import { Fileira } from '../componentes/Fileira'
import { Arte } from '../componentes/Imagens'
import { ListaAtividade } from '../componentes/ListaAtividade'
import { IconeLoja } from '../componentes/Loja'
import { MusicaDoSpotify } from '../componentes/MusicaDoSpotify'
import { SeloDoPlano } from '../componentes/Plano'
import { TituloDoPerfil } from '../componentes/Verificado'
import { Progresso } from '../componentes/Progresso'
import { ListaAmigos } from '../componentes/ListaAmigos'
import { Vazio } from '../componentes/Vazio'
import { NOMES_DAS_LOJAS } from '../formato'
import { contarConquistas, jogadosRecentemente, maisJogados } from '../jogos'
import { calcularNivel, coresDaFaixa, faixaDoNivel, raioInterno, REGRA_DO_NIVEL, type Nivel } from '../nivel'
import { daConta, useGuardado } from '../useGuardado'
import { localidade, t } from '../../../compartilhado/idioma'

interface Props {
  conta: ContaNaTela
  jogos: JogoNaTela[]
  /** `null` até a primeira leitura terminar. */
  retro: JogoDoRetro[] | null
  colecao: ConquistaComJogo[]
  amigos: AmigosNaTela | null
  conversas: ConversaNaTela[]
  aoConversar: (amigo: string) => void
  aba: AbaDoPerfil
  aoMudarAba: (aba: AbaDoPerfil) => void
  aoAbrir: (id: string) => void
  aoFalhar: (erro: string) => void
}

export function Perfil(props: Props) {
  const { conta } = props
  if (conta.nome !== null) return <PerfilConectado {...props} nome={conta.nome} />
  return (
    <>
      <header className="cabecalho">
        <h1>{t('Perfil')}</h1>
      </header>
      <Vazio icone={UserRound} titulo={t('Você ainda não entrou')} texto={t('O login chega em uma próxima versão.')} />
    </>
  )
}

const ABAS = [
  { id: 'geral', nome: t('Visão geral') },
  { id: 'jogos', nome: t('Jogos') },
  { id: 'conquistas', nome: t('Conquistas') },
  { id: 'atividade', nome: t('Atividade') },
  { id: 'amigos', nome: t('Amigos') }
] as const

export type AbaDoPerfil = (typeof ABAS)[number]['id']

function PerfilConectado(props: Props & { nome: string }) {
  const { conta, nome, jogos, retro, colecao, amigos, conversas, aoConversar, aba, aoMudarAba: setAba, aoAbrir, aoFalhar } = props
  const [adicionando, setAdicionando] = useState(false)
  const [editando, setEditando] = useState(false)
  // Até a 0.20.0, a arte escolhida ficava só neste aparelho. Ela vai para a conta quando a pessoa salvar o perfil.
  const [antigo, setAntigo] = useGuardado(daConta('perfil-fundo', conta.id))
  const fundo = conta.fundo ?? antigo
  const jogados = maisJogados(jogos)
  const capa = jogos.find((j) => j.id === fundo) ?? jogados[0]
  const nivel = conta.nivelPronto && retro ? calcularNivel(jogos, retro) : null
  const faixa = nivel && faixaDoNivel(nivel.numero)
  const comum = { aoAbrir, aoFalhar }

  return (
    <>
      <header className="destaque perfil" style={faixa ? coresDaFaixa(faixa) : undefined}>
        {capa && <Arte key={capa.id} jogo={capa} />}
        <span className="foto-perfil" style={{ '--folga': faixa && 1 / raioInterno(faixa) } as CSSProperties}>
          {faixa && <BordaNivel faixa={faixa} traco={1.6} />}
          <Avatar conta={conta} />
        </span>
        <div>
          <TituloDoPerfil nome={nome} selo={conta.verificacao} />
          <SeloDoPlano assinatura={conta.assinatura} />
          <Situacao jogos={jogos} />
          {amigos?.musica.tocando && <MusicaDoSpotify musica={amigos.musica.tocando} inteira />}
          {conta.descricao && <p className="descricao">{conta.descricao}</p>}
          <Lojas jogos={jogos} />
        </div>
        <button type="button" className="secundario" onClick={() => setEditando(true)}>
          <Pencil aria-hidden size={18} />
          {t('Editar perfil')}
        </button>
      </header>
      <Numeros jogos={jogos} retro={retro ?? []} nivel={nivel} />
      {conta.jogosPrivados && (
        <p className="nota">
          {t('A Steam não mostrou os jogos da sua conta. Na Steam, abra Editar perfil, Privacidade, e deixe “Detalhes dos jogos” como Público. Depois, use “Importar jogos” na biblioteca.')}
        </p>
      )}
      <nav className="abas" aria-label={t('Perfil')}>
        {ABAS.map(({ id, nome }) => (
          <button
            key={id}
            type="button"
            aria-current={aba === id ? 'page' : undefined}
            onClick={() => setAba(id)}
          >
            {nome}
          </button>
        ))}
      </nav>
      {aba === 'geral' && (
        <div className="geral">
          <Fileira
            titulo={t('Mais jogados')}
            jogos={jogados}
            colunas={3}
            mais={{ nome: t('Ver todos'), abrir: () => setAba('jogos') }}
            {...comum}
          />
          <section className="fileira" aria-label={t('Vitrine de conquistas')}>
            <header>
              <h2>{t('Vitrine de conquistas')}</h2>
              {colecao.length > 0 && (
                <button type="button" className="mais" onClick={() => setAba('conquistas')}>
                  {t('Ver todas')}
                  <ArrowRight aria-hidden size={16} />
                </button>
              )}
            </header>
            {colecao.length > 0 ? (
              <ListaVitrine conquistas={vitrine(colecao).slice(0, 3)} aoAbrir={aoAbrir} />
            ) : (
              <p className="nota">
                {conta.logins.some((l) => l.provedor === 'steam')
                  ? t('Suas conquistas mais raras aparecem aqui assim que a Steam responder.')
                  : t('Ligue a Steam em Configurações ou jogue algo de fora dela para ver suas conquistas aqui.')}
              </p>
            )}
          </section>
        </div>
      )}
      {aba === 'jogos' && (
        <ul className="grade todos">
          {jogados.map((jogo) => (
            <CartaoJogo key={jogo.id} jogo={jogo} {...comum} />
          ))}
        </ul>
      )}
      {aba === 'conquistas' && <TodasAsConquistas conquistas={colecao} aoAbrir={aoAbrir} />}
      {aba === 'atividade' && <ListaAtividade jogos={jogos} colecao={colecao} aoAbrir={aoAbrir} />}
      {aba === 'amigos' && amigos && (
        <div className="aba-amigos">
          <button type="button" className="secundario" onClick={() => setAdicionando(true)}>
            <UserPlus aria-hidden size={18} />
            {t('Adicionar amigo')}
          </button>
          <ListaAmigos amigos={amigos} conversas={conversas} aoConversar={aoConversar} aoFalhar={aoFalhar} />
        </div>
      )}
      {adicionando && amigos && (
        <AdicionarAmigo codigo={amigos.codigo} aoFechar={() => setAdicionando(false)} />
      )}
      {editando && (
        <EditarPerfil
          conta={{ ...conta, nome }}
          jogos={jogados}
          fundo={fundo}
          aoSalvar={() => setAntigo(null)}
          aoFechar={() => setEditando(false)}
        />
      )}
    </>
  )
}

/** Jogo aberto agora ou, sem um, o último. */
function Situacao({ jogos }: { jogos: JogoNaTela[] }) {
  const aberto = jogos.find((j) => j.rodando)
  const [ultimo] = jogadosRecentemente(jogos)
  const jogo = aberto ?? ultimo
  if (!jogo) return null
  return (
    <p className={aberto ? 'situacao jogando' : 'situacao'}>
      <Gamepad2 aria-hidden size={22} />
      {aberto ? t('Jogando') : t('Jogou por último')} {jogo.nome}
    </p>
  )
}

function Lojas({ jogos }: { jogos: JogoNaTela[] }) {
  const lojas = (['steam', 'epic', 'gog', 'battlenet'] as const).filter((o) => jogos.some((j) => j.origem === o))
  return (
    <ul className="lojas">
      {lojas.map((origem) => (
        <li key={origem} title={NOMES_DAS_LOJAS[origem]}>
          <IconeLoja origem={origem} size={24} />
          <span className="so-leitor">{NOMES_DAS_LOJAS[origem]}</span>
        </li>
      ))}
    </ul>
  )
}

/** Sem o nível, as conquistas ainda estão sendo contadas. */
function Numeros({ jogos, retro, nivel }: { jogos: JogoNaTela[]; retro: JogoDoRetro[]; nivel: Nivel | null }) {
  const horas = Math.floor(jogos.reduce((soma, j) => soma + j.segundosJogados, 0) / 3600)
  const contagem = contarConquistas(jogos, retro)
  const conquistas = nivel && contagem.feitas
  const platinas = nivel && contagem.platinas
  const numeros: [string, LucideIcon, number | null, string][] = [
    ['horas', Clock, horas, horas === 1 ? t('Hora jogada') : t('Horas jogadas')],
    ['jogos', Gamepad2, jogos.length, jogos.length === 1 ? t('Jogo') : t('Jogos')],
    ['conquistas-ganhas', Trophy, conquistas, conquistas === 1 ? t('Conquista') : t('Conquistas')],
    ['platinas', Gem, platinas, platinas === 1 ? t('Platina') : t('Platinas')]
  ]
  return (
    <ul className="numeros">
      {nivel ? <CartaoNivel nivel={nivel} /> : <NivelCarregando />}
      {numeros.map(([id, Icone, valor, texto]) => (
        <li key={id} className={id} title={id === 'platinas' ? t('Jogos com todas as conquistas') : undefined}>
          <Icone aria-hidden size={34} strokeWidth={1.75} />
          <span>
            <strong>{valor?.toLocaleString(localidade()) ?? '…'}</strong> {texto}
          </span>
        </li>
      ))}
    </ul>
  )
}

function CartaoNivel({ nivel: { numero, feito, meta } }: { nivel: Nivel }) {
  const faixa = faixaDoNivel(numero)
  return (
    <li className="nivel" title={REGRA_DO_NIVEL} style={coresDaFaixa(faixa)}>
      <span className="selo-nivel" aria-hidden>
        <BordaNivel faixa={faixa} traco={4} />
        <b className={numero > 99 ? 'longo' : undefined}>{numero}</b>
      </span>
      <div>
        <p>
          <strong>{t('Nível {numero}', { numero })}</strong>
          <span>
            {t('{feito} / {meta} XP', { feito: feito.toLocaleString(localidade()), meta: meta.toLocaleString(localidade()) })}
          </span>
        </p>
        <Progresso feitas={feito} total={meta} />
      </div>
    </li>
  )
}
