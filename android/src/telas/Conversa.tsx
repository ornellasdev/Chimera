import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ConversaNaTela } from '@app/compartilhado/api'
import { Conversa as Mensagens } from '@app/renderer/src/componentes/Conversa'
import { descreverAmigo, Foto } from '@app/renderer/src/componentes/ListaAmigos'
import { NomeDaPessoa } from '@app/renderer/src/componentes/Verificado'
import { MenuDoAmigo } from '@app/renderer/src/componentes/MenuDoAmigo'
import { BotaoCriarPartida } from '@app/renderer/src/componentes/Partidas'
import { PerfilDoAmigo } from '@app/renderer/src/componentes/PerfilDoAmigo'
import { Sala } from '@app/renderer/src/componentes/Sala'
import { BotaoLigar } from '@app/renderer/src/componentes/Voz'
import { conversaCom } from '@app/renderer/src/mensagens'
import { useAmigos } from '@app/renderer/src/useAmigos'
import { useVoz } from '@app/renderer/src/voz/contexto'
import type { Motor } from '../motor/motor'
import { t } from '@app/compartilhado/idioma'

interface Props {
  motor: Motor
  id: string
  conversas: ConversaNaTela[]
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
}

export function Conversa({ motor, id, conversas, aoVoltar, aoFalhar }: Props) {
  const amigos = useAmigos()
  const amigo = amigos?.amigos.find((a) => a.id === id)
  const [vendo, setVendo] = useState(false)
  const sumiu = amigos?.situacao === 'pronta' && !amigo
  useEffect(() => {
    if (sumiu) aoVoltar()
  }, [sumiu, aoVoltar])
  useEffect(() => void motor.pedirAvisos(), [motor])
  const { chamada, chamadas } = useVoz()
  if (!amigo) return null
  const novas = conversas.find((c) => c.amigo === amigo.id)?.novas ?? 0
  const mensagens = (
    <Mensagens
      key={amigo.id}
      lugar={conversaCom(amigo)}
      novas={novas}
      quem={(de) => (de === amigo.id ? amigo : undefined)}
      acoes={<BotaoCriarPartida rascunho={{ amigos: [amigo.id] }} />}
      aoFalhar={aoFalhar}
    />
  )
  const botaoVoltar = (
    <button type="button" className="icone voltar" aria-label={t('Voltar')} onClick={aoVoltar}>
      <ArrowLeft aria-hidden size={24} />
    </button>
  )
  const menu = <MenuDoAmigo amigo={amigo} aoConversar={() => {}} />
  if (chamada.estaEm({ amigo: amigo.id })) {
    return (
      <Sala
        sala={{ onde: { amigo: amigo.id }, nome: amigo.nome }}
        pessoas={chamadas.find((c) => c.amigo === amigo.id)?.pessoas ?? []}
        jogoDe={(de) => (de === amigo.id ? amigo.jogo?.nome : undefined)}
        antes={botaoVoltar}
        opcoes={menu}
        chat={mensagens}
        novas={novas}
      />
    )
  }
  return (
    <>
      <header>
        {botaoVoltar}
        <button type="button" className="abrir-perfil" title={t('Ver perfil')} onClick={() => setVendo(true)}>
          <Foto key={amigo.avatar} pessoa={amigo} estado={amigo.estado} />
          <div>
            <h1>
              <NomeDaPessoa pessoa={amigo} size={18} />
            </h1>
            <p>{descreverAmigo(amigo)}</p>
          </div>
        </button>
        <BotaoLigar amigo={amigo} />
        {menu}
      </header>
      {mensagens}
      {vendo && <PerfilDoAmigo amigo={amigo} aoFechar={() => setVendo(false)} />}
    </>
  )
}
