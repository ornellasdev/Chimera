import { ArrowLeft, Hash, Plus, Server } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CanalNaTela, ServidorNaTela } from '@app/compartilhado/api'
import { LateralDoCanal, silenciarCanal, type Lateral } from '@app/renderer/src/componentes/Canal'
import { Conversa } from '@app/renderer/src/componentes/Conversa'
import { Novas } from '@app/renderer/src/componentes/ListaAmigos'
import { JogosEmComum } from '@app/renderer/src/componentes/JogosEmComum'
import { BotaoCriarPartida, ListaDePartidas } from '@app/renderer/src/componentes/Partidas'
import { Sala } from '@app/renderer/src/componentes/Sala'
import {
  BotaoConvidar,
  CanaisDoServidor,
  canaisDeTexto,
  CapaDoServidor,
  type LugarNoServidor,
  MembrosDoServidor,
  novasDoServidor,
  OpcoesDoCanal,
  OpcoesDoServidor,
  salaDoCanal,
  SimboloDoServidor,
  useMembros
} from '@app/renderer/src/componentes/Servidores'
import { Vazio } from '@app/renderer/src/componentes/Vazio'
import { NomeDoServidor } from '@app/renderer/src/componentes/Verificado'
import { mensagensDoCanal } from '@app/renderer/src/mensagens'
import { ContextoDosMembros } from '@app/renderer/src/miniPerfil'
import { Cabecalho } from '../Cabecalho'
import { t } from '@app/compartilhado/idioma'

interface PropsLista {
  servidores: ServidorNaTela[]
  aoAbrir: (id: string) => void
  aoAdicionar: () => void
}

export function Servidores({ servidores, aoAbrir, aoAdicionar }: PropsLista) {
  return (
    <>
      <Cabecalho titulo={t('Servidores')}>
        <button type="button" className="icone" aria-label={t('Adicionar servidor')} onClick={aoAdicionar}>
          <Plus aria-hidden size={26} />
        </button>
      </Cabecalho>
      {servidores.length === 0 ? (
        <Vazio icone={Server} titulo={t('Reúna a galera')} texto={t('Crie um servidor, ou entre em um com o código ou o link do convite.')}>
          <div className="acoes">
            <button type="button" className="principal" onClick={aoAdicionar}>
              <Plus aria-hidden size={20} />
              {t('Adicionar servidor')}
            </button>
          </div>
        </Vazio>
      ) : (
        <ul className="lista-servidores">
          {servidores.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => aoAbrir(s.id)}>
                <SimboloDoServidor servidor={s} />
                <strong>
                  <NomeDoServidor servidor={s} />
                </strong>
                <Novas quantas={novasDoServidor(s)} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

interface Props {
  /** Some se a pessoa sair, for removida ou o servidor for apagado. */
  servidor: ServidorNaTela | undefined
  /** Ids dos amigos, que são quem dá para convidar para uma partida. */
  amigos: string[]
  lugar?: LugarNoServidor
  aoAbrir: (lugar: LugarNoServidor) => void
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
}

export function Servidor(props: Props) {
  const membros = useMembros(props.servidor)
  return (
    <ContextoDosMembros value={membros.membros}>
      <PaginaDoServidor {...props} membros={membros} />
    </ContextoDosMembros>
  )
}

function PaginaDoServidor({ servidor, amigos, lugar, membros, aoAbrir, aoVoltar, aoFalhar }: Props & { membros: ReturnType<typeof useMembros> }) {
  const canal = servidor?.canais.find((c) => c.id === lugar)
  const sumiu = !servidor || (typeof lugar === 'number' && !canal)
  useEffect(() => {
    if (sumiu) aoVoltar()
  }, [sumiu, aoVoltar])
  if (!servidor) return null
  if (canal) {
    const abrirMembros = () => aoAbrir('membros')
    return <Canal servidor={servidor} canal={canal} membros={membros} abrirMembros={abrirMembros} aoVoltar={aoVoltar} aoFalhar={aoFalhar} />
  }
  const primeiro = canaisDeTexto(servidor)[0]?.id
  if (lugar === 'eventos') {
    return (
      <>
        <Cabecalho titulo={t('Eventos')} detalhe={servidor.nome} aoVoltar={aoVoltar} />
        <ListaDePartidas semTitulo servidor={servidor.id} rascunho={{ canal: primeiro }} aoFalhar={aoFalhar} />
      </>
    )
  }
  if (lugar === 'jogos') {
    return (
      <>
        <Cabecalho titulo={t('Jogos em comum')} detalhe={servidor.nome} aoVoltar={aoVoltar} />
        <JogosEmComum semTitulo pessoas={membros.membros?.filter((m) => !m.eu) ?? null} amigos={amigos} canal={primeiro} />
      </>
    )
  }
  if (lugar === 'membros') {
    return (
      <>
        <Cabecalho titulo={t('Membros')} detalhe={servidor.nome} aoVoltar={aoVoltar}>
          <BotaoConvidar servidor={servidor} />
        </Cabecalho>
        <MembrosDoServidor servidor={servidor} {...membros} aoFalhar={aoFalhar} />
      </>
    )
  }
  return (
    <>
      <CapaDoServidor servidor={servidor}>
        <BotaoVoltar aoVoltar={aoVoltar} />
        <OpcoesDoServidor servidor={servidor} aoCriarCanal={aoAbrir} />
      </CapaDoServidor>
      <CanaisDoServidor servidor={servidor} paginas={['eventos', 'jogos', 'membros']} aoAbrir={aoAbrir} />
    </>
  )
}

const BotaoVoltar = ({ aoVoltar }: { aoVoltar: () => void }) => (
  <button type="button" className="icone voltar" aria-label={t('Voltar')} onClick={aoVoltar}>
    <ArrowLeft aria-hidden size={24} />
  </button>
)

interface PropsDoCanal {
  servidor: ServidorNaTela
  canal: CanalNaTela
  membros: ReturnType<typeof useMembros>
  abrirMembros: () => void
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
}

/** Um canal de texto, com a busca e as fixadas por cima dele, ou uma sala de voz. */
function Canal({ servidor, canal, membros, abrirMembros, aoVoltar, aoFalhar }: PropsDoCanal) {
  const [lateral, setLateral] = useState<Lateral | null>(null)
  const [alvo, setAlvo] = useState<{ id: number } | null>(null)
  const membro = (id: string) => membros.membros?.find((m) => m.id === id)
  const conversa = (
    <Conversa
      lugar={mensagensDoCanal(canal, servidor.papel !== 'membro')}
      novas={canal.novas}
      quem={membro}
      alvo={alvo}
      acoes={canal.tipo === 'texto' && <BotaoCriarPartida rascunho={{ canal: canal.id }} />}
      aoFalhar={aoFalhar}
    />
  )
  if (canal.tipo === 'voz') {
    return (
      <Sala
        sala={salaDoCanal(servidor, canal)}
        pessoas={canal.pessoas ?? []}
        jogoDe={(id) => membro(id)?.jogo?.nome}
        antes={<BotaoVoltar aoVoltar={aoVoltar} />}
        opcoes={<OpcoesDoCanal servidor={servidor} canal={canal} />}
        chat={conversa}
        novas={canal.silenciado ? 0 : canal.novas}
      />
    )
  }
  return (
    <>
      <header>
        <BotaoVoltar aoVoltar={aoVoltar} />
        <Hash aria-hidden size={24} />
        <div>
          <h1>{canal.nome}</h1>
          <p>{servidor.nome}</p>
        </div>
        <OpcoesDoCanal servidor={servidor} canal={canal}>
          <button type="button" onClick={() => setLateral('busca')}>
            {t('Buscar mensagens')}
          </button>
          <button type="button" onClick={() => setLateral('fixadas')}>
            {t('Mensagens fixadas')}
          </button>
          <button type="button" onClick={() => void silenciarCanal(canal, aoFalhar)}>
            {canal.silenciado ? t('Voltar a avisar') : t('Silenciar canal')}
          </button>
          <button type="button" onClick={abrirMembros}>
            {t('Membros')}
          </button>
        </OpcoesDoCanal>
      </header>
      {conversa}
      {lateral && (
        <LateralDoCanal
          key={lateral}
          servidor={servidor}
          canal={canal}
          qual={lateral}
          membros={membros}
          aoIr={(id) => {
            setLateral(null)
            setAlvo({ id })
          }}
          aoFechar={() => setLateral(null)}
          aoFalhar={aoFalhar}
        />
      )}
    </>
  )
}
