import { Hash, LogIn, Plus, Server } from 'lucide-react'
import { useState } from 'react'
import type { CanalNaTela, ServidorNaTela } from '../../../compartilhado/api'
import { BotoesDoCanal, LateralDoCanal, type Lateral } from '../componentes/Canal'
import { Conversa } from '../componentes/Conversa'
import { JogosEmComum } from '../componentes/JogosEmComum'
import { BotaoCriarPartida, ListaDePartidas } from '../componentes/Partidas'
import { Sala } from '../componentes/Sala'
import {
  CanaisDoServidor,
  canaisDeTexto,
  CapaDoServidor,
  type LugarNoServidor,
  OpcoesDoCanal,
  OpcoesDoServidor,
  salaDoCanal,
  useMembros
} from '../componentes/Servidores'
import { Vazio } from '../componentes/Vazio'
import { PainelDeVoz } from '../componentes/Voz'
import { mensagensDoCanal } from '../mensagens'
import { ContextoDosMembros } from '../miniPerfil'
import { useGuardado } from '../useGuardado'
import type { SalaAberta } from '../voz/chamada'
import { t } from '../../../compartilhado/idioma'

/** A partir desta largura, a coluna dos membros cabe ao lado das mensagens. */
const CABEM_OS_MEMBROS = '(min-width: 1181px)'

interface Props {
  entrou: boolean
  /** `null` se a pessoa ainda não escolheu um, ou saiu dele. */
  servidor: ServidorNaTela | null
  /** Ids dos amigos, que são quem dá para convidar para uma partida. */
  amigos: string[]
  lugar?: LugarNoServidor
  aoAbrir: (lugar: LugarNoServidor) => void
  aoAdicionar: () => void
  /** Volta à sala da chamada aberta, que pode ser em outro lugar. */
  abrirSala: (sala: SalaAberta) => void
  abrirPerfil: () => void
  aoFalhar: (erro: string) => void
}

export function Servidor({ entrou, servidor, amigos, lugar, aoAbrir, aoAdicionar, abrirSala, abrirPerfil, aoFalhar }: Props) {
  const membros = useMembros(entrou ? servidor : null)
  if (!entrou) {
    return (
      <Vazio icone={Server} titulo={t('Reúna a galera em um servidor')} texto={t('Entre na sua conta para criar um ou aceitar um convite.')}>
        <div className="acoes">
          <button type="button" className="secundario" onClick={abrirPerfil}>
            <LogIn aria-hidden size={18} />
            {t('Ir para o perfil')}
          </button>
        </div>
      </Vazio>
    )
  }
  if (!servidor) {
    return (
      <Vazio icone={Server} titulo={t('Escolha um servidor')} texto={t('Eles ficam na barra da esquerda. Crie o seu, ou entre em um com o código ou o link do convite.')}>
        <div className="acoes">
          <button type="button" className="principal" onClick={aoAdicionar}>
            <Plus aria-hidden size={18} />
            {t('Adicionar servidor')}
          </button>
        </div>
      </Vazio>
    )
  }

  const [primeiro] = canaisDeTexto(servidor)
  const naPagina = lugar === 'eventos' || lugar === 'jogos'
  // Um canal apagado dá lugar ao primeiro.
  const canal = naPagina ? undefined : (servidor.canais.find((c) => c.id === lugar) ?? primeiro)
  return (
    <ContextoDosMembros value={membros.membros}>
    <div className="social no-servidor">
      <nav aria-label={servidor.nome}>
        <CapaDoServidor servidor={servidor}>
          <OpcoesDoServidor servidor={servidor} aoCriarCanal={aoAbrir} />
        </CapaDoServidor>
        <div className="lugares">
          <CanaisDoServidor servidor={servidor} paginas={['eventos', 'jogos']} aberto={naPagina ? lugar : canal?.id} aoAbrir={aoAbrir} />
        </div>
        <PainelDeVoz aoAbrir={abrirSala} soLigado />
      </nav>
      {lugar === 'eventos' ? (
        <section className="com-partidas" aria-label={t('Eventos')}>
          <ListaDePartidas servidor={servidor.id} rascunho={{ canal: primeiro?.id }} aoFalhar={aoFalhar} />
        </section>
      ) : lugar === 'jogos' ? (
        <section className="com-partidas" aria-label={t('Jogos em comum')}>
          <JogosEmComum pessoas={membros.membros?.filter((m) => !m.eu) ?? null} amigos={amigos} canal={primeiro?.id} />
        </section>
      ) : canal ? (
        <Canal key={canal.id} servidor={servidor} canal={canal} lidos={membros} aoFalhar={aoFalhar} />
      ) : (
        <Vazio icone={Hash} titulo={t('Nenhum canal ainda')} texto={t('As conversas do servidor acontecem nos canais.')} />
      )}
    </div>
    </ContextoDosMembros>
  )
}

interface PropsDoCanal {
  servidor: ServidorNaTela
  canal: CanalNaTela
  lidos: ReturnType<typeof useMembros>
  aoFalhar: (erro: string) => void
}

/** O canal aberto: as mensagens com a coluna do lado, ou a sala de voz com o chat dela. */
function Canal({ servidor, canal, lidos, aoFalhar }: PropsDoCanal) {
  const [membrosFechados, setMembrosFechados] = useGuardado('membros-fechados')
  const [lateral, setLateral] = useState<Lateral | null>(
    membrosFechados === null && window.matchMedia(CABEM_OS_MEMBROS).matches ? 'membros' : null
  )
  const [alvo, setAlvo] = useState<{ id: number } | null>(null)
  const membro = (id: string) => lidos.membros?.find((m) => m.id === id)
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
  const opcoes = <OpcoesDoCanal servidor={servidor} canal={canal} />
  if (canal.tipo === 'voz') {
    return (
      <Sala
        sala={salaDoCanal(servidor, canal)}
        pessoas={canal.pessoas ?? []}
        jogoDe={(id) => membro(id)?.jogo?.nome}
        opcoes={opcoes}
        chat={conversa}
        novas={canal.silenciado ? 0 : canal.novas}
      />
    )
  }
  const mudarLateral = (nova: Lateral | null) => {
    setLateral(nova)
    // Fechar os membros vale para todos os canais. Trocar pela busca, só por agora.
    if (lateral === 'membros' && nova === null) setMembrosFechados('sim')
    if (nova === 'membros') setMembrosFechados(null)
  }
  return (
    <>
      <section aria-label={canal.nome}>
        <header>
          <Hash aria-hidden size={26} />
          <h2>{canal.nome}</h2>
          <BotoesDoCanal canal={canal} lateral={lateral} aoMudar={mudarLateral} aoFalhar={aoFalhar} />
          {opcoes}
        </header>
        {conversa}
      </section>
      {lateral && (
        <LateralDoCanal
          key={lateral}
          servidor={servidor}
          canal={canal}
          qual={lateral}
          membros={lidos}
          aoIr={(id) => setAlvo({ id })}
          aoFechar={() => mudarLateral(membrosFechados === null ? 'membros' : null)}
          aoFalhar={aoFalhar}
        />
      )}
    </>
  )
}
