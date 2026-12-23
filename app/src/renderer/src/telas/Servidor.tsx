import { Hash, LogIn, Plus, Server, Ticket, Users, Volume2 } from 'lucide-react'
import type { ServidorNaTela } from '../../../compartilhado/api'
import { Conversa } from '../componentes/Conversa'
import {
  CanaisDoServidor,
  canaisDeTexto,
  OpcoesDoCanal,
  OpcoesDoServidor,
  PessoasDoServidor,
  salaDoCanal,
  SimboloDoServidor
} from '../componentes/Servidores'
import { Vazio } from '../componentes/Vazio'
import { SalaDeVoz } from '../componentes/Voz'
import { mensagensDoCanal } from '../mensagens'

/** Id do canal aberto, ou a lista de pessoas. */
export type LugarNoServidor = number | 'pessoas'

interface Props {
  entrou: boolean
  /** `null` se a pessoa ainda não escolheu um, ou saiu dele. */
  servidor: ServidorNaTela | null
  lugar?: LugarNoServidor
  aoAbrir: (lugar: LugarNoServidor) => void
  aoCriar: () => void
  aoEntrar: () => void
  abrirPerfil: () => void
  aoFalhar: (erro: string) => void
}

export function Servidor({ entrou, servidor, lugar, aoAbrir, aoCriar, aoEntrar, abrirPerfil, aoFalhar }: Props) {
  if (!entrou) {
    return (
      <Vazio icone={Server} titulo="Reúna a galera em um servidor" texto="Entre na sua conta para criar um ou aceitar um convite.">
        <div className="acoes">
          <button type="button" className="secundario" onClick={abrirPerfil}>
            <LogIn aria-hidden size={18} />
            Ir para o perfil
          </button>
        </div>
      </Vazio>
    )
  }
  if (!servidor) {
    return (
      <Vazio icone={Server} titulo="Escolha um servidor" texto="Seus servidores ficam na barra da esquerda. Só entra quem tem convite.">
        <div className="acoes">
          <button type="button" className="principal" onClick={aoCriar}>
            <Plus aria-hidden size={18} />
            Criar servidor
          </button>
          <button type="button" className="secundario" onClick={aoEntrar}>
            <Ticket aria-hidden size={18} />
            Tenho um convite
          </button>
        </div>
      </Vazio>
    )
  }

  // Um canal apagado dá lugar ao primeiro.
  const canal = lugar === 'pessoas' ? undefined : (servidor.canais.find((c) => c.id === lugar) ?? canaisDeTexto(servidor)[0])
  return (
    <div className="social">
      <nav aria-label={servidor.nome}>
        <header>
          <SimboloDoServidor servidor={servidor} />
          <h1>{servidor.nome}</h1>
          <OpcoesDoServidor servidor={servidor} aoCriarCanal={aoAbrir} />
        </header>
        <CanaisDoServidor servidor={servidor} aberto={canal?.id ?? 'pessoas'} aoAbrir={aoAbrir} />
      </nav>
      {canal ? (
        <section aria-label={canal.nome}>
          <header>
            {canal.tipo === 'voz' ? <Volume2 aria-hidden size={24} /> : <Hash aria-hidden size={24} />}
            <h2>{canal.nome}</h2>
            <OpcoesDoCanal key={canal.id} servidor={servidor} canal={canal} />
          </header>
          {canal.tipo === 'voz' ? (
            <SalaDeVoz key={canal.id} sala={salaDoCanal(servidor, canal)} pessoas={canal.pessoas ?? []} />
          ) : (
            <Conversa
              key={canal.id}
              lugar={mensagensDoCanal(canal, servidor.papel !== 'membro')}
              novas={canal.novas}
              aoFalhar={aoFalhar}
            />
          )}
        </section>
      ) : (
        <section aria-label="Pessoas">
          <header>
            <Users aria-hidden size={24} />
            <h2>Pessoas</h2>
          </header>
          <PessoasDoServidor servidor={servidor} aoFalhar={aoFalhar} />
        </section>
      )}
    </div>
  )
}
