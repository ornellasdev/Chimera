import { ArrowLeft, Hash, Plus, Server, Volume2 } from 'lucide-react'
import { useEffect } from 'react'
import type { ServidorNaTela } from '@app/compartilhado/api'
import { Conversa } from '@app/renderer/src/componentes/Conversa'
import { Novas } from '@app/renderer/src/componentes/ListaAmigos'
import {
  CanaisDoServidor,
  novasDoServidor,
  OpcoesDoCanal,
  OpcoesDoServidor,
  PessoasDoServidor,
  salaDoCanal,
  SimboloDoServidor
} from '@app/renderer/src/componentes/Servidores'
import { Vazio } from '@app/renderer/src/componentes/Vazio'
import { SalaDeVoz } from '@app/renderer/src/componentes/Voz'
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
  lugar?: number | 'pessoas'
  aoAbrir: (lugar: number | 'pessoas') => void
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
}

export function Servidor({ servidor, lugar, aoAbrir, aoVoltar, aoFalhar }: Props) {
  const canal = servidor?.canais.find((c) => c.id === lugar)
  const sumiu = !servidor || (typeof lugar === 'number' && !canal)
  useEffect(() => {
    if (sumiu) aoVoltar()
  }, [sumiu, aoVoltar])
  if (!servidor) return null
  if (canal) {
    return (
      <>
        <header>
          <button type="button" className="icone" aria-label="Voltar" onClick={aoVoltar}>
            <ArrowLeft aria-hidden size={24} />
          </button>
          {canal.tipo === 'voz' ? <Volume2 aria-hidden size={24} /> : <Hash aria-hidden size={24} />}
          <div>
            <h1>{canal.nome}</h1>
            <p>{servidor.nome}</p>
          </div>
          <OpcoesDoCanal servidor={servidor} canal={canal} />
        </header>
        {canal.tipo === 'voz' ? (
          <SalaDeVoz sala={salaDoCanal(servidor, canal)} pessoas={canal.pessoas ?? []} />
        ) : (
          <Conversa lugar={mensagensDoCanal(canal, servidor.papel !== 'membro')} novas={canal.novas} aoFalhar={aoFalhar} />
        )}
      </>
    )
  }
  if (lugar === 'pessoas') {
    return (
      <>
        <Cabecalho titulo="Pessoas" detalhe={servidor.nome} aoVoltar={aoVoltar} />
        <PessoasDoServidor servidor={servidor} aoFalhar={aoFalhar} />
      </>
    )
  }
  return (
    <>
      <Cabecalho titulo={servidor.nome} aoVoltar={aoVoltar}>
        <OpcoesDoServidor servidor={servidor} aoCriarCanal={aoAbrir} />
      </Cabecalho>
      <CanaisDoServidor servidor={servidor} aoAbrir={aoAbrir} />
    </>
  )
}
