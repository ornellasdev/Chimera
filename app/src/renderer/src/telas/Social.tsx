import { CalendarDays, Gamepad2, LogIn, MessagesSquare, Users } from 'lucide-react'
import { useState } from 'react'
import { resumir } from '../../../compartilhado/anexos'
import type { AmigosNaTela, ConversaNaTela } from '../../../compartilhado/api'
import { Conversa } from '../componentes/Conversa'
import { descreverAmigo, Foto, Novas } from '../componentes/ListaAmigos'
import { JogosEmComum } from '../componentes/JogosEmComum'
import { MenuDoAmigo } from '../componentes/MenuDoAmigo'
import { BotaoCriarPartida, ListaDePartidas } from '../componentes/Partidas'
import { PerfilDoAmigo } from '../componentes/PerfilDoAmigo'
import { conversaCom } from '../mensagens'
import { Vazio } from '../componentes/Vazio'
import { NomeDaPessoa } from '../componentes/Verificado'
import { BotaoLigar } from '../componentes/Voz'
import { Sala } from '../componentes/Sala'
import { useVoz } from '../voz/contexto'
import { t } from '../../../compartilhado/idioma'

/** O que a tela mostra no lugar de uma conversa. */
export type LugarNoSocial = 'partidas' | 'jogos'

interface Props {
  /** `null` para quem não entrou na conta. */
  amigos: AmigosNaTela | null
  conversas: ConversaNaTela[]
  /** Id do amigo da conversa aberta. */
  aberta: string | null
  aoAbrir: (amigo: string) => void
  lugar: LugarNoSocial | null
  aoIrPara: (lugar: LugarNoSocial) => void
  abrirPerfil: () => void
  aoFalhar: (erro: string) => void
}

const ATALHOS = [
  { id: 'partidas', nome: t('Partidas'), icone: CalendarDays },
  { id: 'jogos', nome: t('Jogos em comum'), icone: Gamepad2 }
] as const

export function Social({ amigos, conversas, aberta, aoAbrir, lugar, aoIrPara, abrirPerfil, aoFalhar }: Props) {
  const [vendo, setVendo] = useState(false)
  const { chamada, chamadas } = useVoz()
  if (!amigos) {
    return (
      <Vazio icone={MessagesSquare} titulo={t('Converse com seus amigos')} texto={t('Entre na sua conta para mandar mensagens.')}>
        <div className="acoes">
          <button type="button" className="secundario" onClick={abrirPerfil}>
            <LogIn aria-hidden size={18} />
            {t('Ir para o perfil')}
          </button>
        </div>
      </Vazio>
    )
  }
  if (amigos.amigos.length === 0 && !lugar) {
    return amigos.situacao === 'pronta' ? (
      <Vazio icone={Users} titulo={t('Nenhum amigo ainda')} texto={t('As conversas aparecem aqui quando alguém aceitar o seu pedido.')}>
        <div className="acoes">
          <button type="button" className="secundario" onClick={abrirPerfil}>
            {t('Ir para o perfil')}
          </button>
        </div>
      </Vazio>
    ) : (
      <p role="status">{t('Buscando os amigos…')}</p>
    )
  }

  // Quem já conversou vem primeiro, na ordem das conversas.
  const linhas = amigos.amigos
    .map((amigo) => {
      const lugar = conversas.findIndex((c) => c.amigo === amigo.id)
      return { amigo, conversa: conversas[lugar], lugar: lugar < 0 ? conversas.length : lugar }
    })
    .sort((a, b) => a.lugar - b.lugar)
  const atual = lugar ? undefined : linhas.find(({ amigo }) => amigo.id === aberta)
  const amigo = atual?.amigo
  const novas = atual?.conversa?.novas ?? 0
  const conversa = amigo && (
    <Conversa key={amigo.id} lugar={conversaCom(amigo)} novas={novas} quem={(id) => (id === amigo.id ? amigo : undefined)} acoes={<BotaoCriarPartida rascunho={{ amigos: [amigo.id] }} />} aoFalhar={aoFalhar} />
  )
  const naChamada = amigo !== undefined && chamada.estaEm({ amigo: amigo.id })
  return (
    <div className={naChamada ? 'social em-chamada' : 'social'}>
      <nav aria-label={t('Conversas')}>
        <ul className="atalhos">
          {ATALHOS.map(({ id, nome, icone: Icone }) => (
            <li key={id}>
              <button type="button" aria-current={lugar === id ? 'true' : undefined} onClick={() => aoIrPara(id)}>
                <Icone aria-hidden size={20} />
                {nome}
              </button>
            </li>
          ))}
        </ul>
        <h1>{t('Conversas')}</h1>
        <ul>
          {linhas.map(({ amigo, conversa }) => (
            <li key={amigo.id}>
              <button type="button" aria-current={amigo.id === atual?.amigo.id ? 'true' : undefined} onClick={() => aoAbrir(amigo.id)}>
                <Foto key={amigo.avatar} pessoa={amigo} estado={amigo.estado} />
                <span>
                  <strong>
                    <NomeDaPessoa pessoa={amigo} />
                  </strong>
                  <span>
                    {conversa ? `${conversa.ultima.minha ? t('Você: ') : ''}${resumir(conversa.ultima)}` : descreverAmigo(amigo)}
                  </span>
                </span>
                <Novas quantas={conversa?.novas ?? 0} />
              </button>
              <MenuDoAmigo amigo={amigo} aoConversar={() => aoAbrir(amigo.id)} naLinha semBotao />
            </li>
          ))}
        </ul>
      </nav>
      {lugar === 'partidas' && (
        <section className="com-partidas" aria-label={t('Partidas')}>
          <ListaDePartidas aoFalhar={aoFalhar} />
        </section>
      )}
      {lugar === 'jogos' && (
        <section className="com-partidas" aria-label={t('Jogos em comum')}>
          <JogosEmComum pessoas={amigos.amigos} amigos={amigos.amigos.map((a) => a.id)} />
        </section>
      )}
      {lugar ? null : amigo ? (
        naChamada ? (
          <Sala
            sala={{ onde: { amigo: amigo.id }, nome: amigo.nome }}
            pessoas={chamadas.find((c) => c.amigo === amigo.id)?.pessoas ?? []}
            jogoDe={(id) => (id === amigo.id ? amigo.jogo?.nome : undefined)}
            antes={<Foto key={amigo.avatar} pessoa={amigo} estado={amigo.estado} />}
            opcoes={<MenuDoAmigo key={amigo.id} amigo={amigo} aoConversar={() => {}} />}
            chat={conversa}
            novas={novas}
          />
        ) : (
          <section aria-label={amigo.nome}>
            <header>
              <button type="button" className="abrir-perfil" title={t('Ver perfil')} onClick={() => setVendo(true)}>
                <Foto key={amigo.avatar} pessoa={amigo} estado={amigo.estado} />
                <div>
                  <h2>
                    <NomeDaPessoa pessoa={amigo} size={18} />
                  </h2>
                  <p>{descreverAmigo(amigo)}</p>
                </div>
              </button>
              <BotaoLigar amigo={amigo} />
              <MenuDoAmigo key={amigo.id} amigo={amigo} aoConversar={() => {}} />
            </header>
            {conversa}
            {vendo && <PerfilDoAmigo amigo={amigo} aoFechar={() => setVendo(false)} />}
          </section>
        )
      ) : (
        <Vazio icone={MessagesSquare} titulo={t('Escolha um amigo')} texto={t('As mensagens aparecem aqui.')} />
      )}
    </div>
  )
}
