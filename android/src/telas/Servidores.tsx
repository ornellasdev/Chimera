import { ArrowLeft, Hash, Plus, Server } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CanalNaTela, ServidorNaTela } from '@app/compartilhado/api'
import { LateralDoCanal, silenciarCanal, type Lateral } from '@app/renderer/src/componentes/Canal'
import { Conversa } from '@app/renderer/src/componentes/Conversa'
import { Novas } from '@app/renderer/src/componentes/ListaAmigos'
import { Sala } from '@app/renderer/src/componentes/Sala'
import {
  BotaoConvidar,
  CanaisDoServidor,
  CapaDoServidor,
  MembrosDoServidor,
  novasDoServidor,
  OpcoesDoCanal,
  OpcoesDoServidor,
  salaDoCanal,
  SimboloDoServidor,
  useMembros
} from '@app/renderer/src/componentes/Servidores'
import { Vazio } from '@app/renderer/src/componentes/Vazio'
import { mensagensDoCanal } from '@app/renderer/src/mensagens'
import { Cabecalho } from '../Cabecalho'

interface PropsLista {
  servidores: ServidorNaTela[]
  aoAbrir: (id: string) => void
  aoAdicionar: () => void
}

export function Servidores({ servidores, aoAbrir, aoAdicionar }: PropsLista) {
  return (
    <>
      <Cabecalho titulo="Servidores">
        <button type="button" className="icone" aria-label="Adicionar servidor" onClick={aoAdicionar}>
          <Plus aria-hidden size={26} />
        </button>
      </Cabecalho>
      {servidores.length === 0 ? (
        <Vazio icone={Server} titulo="Reúna a galera" texto="Crie um servidor, ou entre em um com o código ou o link do convite.">
          <div className="acoes">
            <button type="button" className="principal" onClick={aoAdicionar}>
              <Plus aria-hidden size={20} />
              Adicionar servidor
            </button>
          </div>
        </Vazio>
      ) : (
        <ul className="lista-servidores">
          {servidores.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => aoAbrir(s.id)}>
                <SimboloDoServidor servidor={s} />
                <strong>{s.nome}</strong>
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
  lugar?: number | 'membros'
  aoAbrir: (lugar: number | 'membros') => void
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
}

export function Servidor({ servidor, lugar, aoAbrir, aoVoltar, aoFalhar }: Props) {
  const canal = servidor?.canais.find((c) => c.id === lugar)
  const membros = useMembros(servidor)
  const sumiu = !servidor || (typeof lugar === 'number' && !canal)
  useEffect(() => {
    if (sumiu) aoVoltar()
  }, [sumiu, aoVoltar])
  if (!servidor) return null
  if (canal) {
    const abrirMembros = () => aoAbrir('membros')
    return <Canal servidor={servidor} canal={canal} membros={membros} abrirMembros={abrirMembros} aoVoltar={aoVoltar} aoFalhar={aoFalhar} />
  }
  if (lugar === 'membros') {
    return (
      <>
        <Cabecalho titulo="Membros" detalhe={servidor.nome} aoVoltar={aoVoltar}>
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
      <CanaisDoServidor servidor={servidor} aoAbrir={aoAbrir} abrirMembros={() => aoAbrir('membros')} />
    </>
  )
}

const BotaoVoltar = ({ aoVoltar }: { aoVoltar: () => void }) => (
  <button type="button" className="icone voltar" aria-label="Voltar" onClick={aoVoltar}>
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
            Buscar mensagens
          </button>
          <button type="button" onClick={() => setLateral('fixadas')}>
            Mensagens fixadas
          </button>
          <button type="button" onClick={() => void silenciarCanal(canal, aoFalhar)}>
            {canal.silenciado ? 'Voltar a avisar' : 'Silenciar canal'}
          </button>
          <button type="button" onClick={abrirMembros}>
            Membros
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
