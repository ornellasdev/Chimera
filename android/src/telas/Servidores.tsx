import { ArrowLeft, Hash, Plus, Server, Ticket, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ServidorNaTela } from '@app/compartilhado/api'
import { Conversa } from '@app/renderer/src/componentes/Conversa'
import { Novas } from '@app/renderer/src/componentes/ListaAmigos'
import {
  CanaisDoServidor,
  DialogoConviteRecebido,
  DialogoServidor,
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

export function Servidores({ servidores, aoAbrir }: { servidores: ServidorNaTela[]; aoAbrir: (id: string) => void }) {
  const [novo, setNovo] = useState<'criar' | 'entrar' | null>(null)
  const fechar = () => setNovo(null)
  return (
    <>
      <Cabecalho titulo="Servidores">
        <button type="button" className="icone" aria-label="Entrar com um convite" onClick={() => setNovo('entrar')}>
          <Ticket aria-hidden size={24} />
        </button>
        <button type="button" className="icone" aria-label="Criar servidor" onClick={() => setNovo('criar')}>
          <Plus aria-hidden size={26} />
        </button>
      </Cabecalho>
      {servidores.length === 0 ? (
        <Vazio icone={Server} titulo="Reúna a galera" texto="Crie um servidor ou entre com o convite de alguém." />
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
      {novo === 'criar' && <DialogoServidor aoCriar={aoAbrir} aoFechar={fechar} />}
      {novo === 'entrar' && <DialogoConviteRecebido aoEntrar={aoAbrir} aoFechar={fechar} />}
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
