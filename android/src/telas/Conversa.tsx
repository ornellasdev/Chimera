import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ConversaNaTela } from '@app/compartilhado/api'
import { Conversa as Mensagens } from '@app/renderer/src/componentes/Conversa'
import { descreverAmigo, Foto } from '@app/renderer/src/componentes/ListaAmigos'
import { MenuDoAmigo } from '@app/renderer/src/componentes/MenuDoAmigo'
import { PerfilDoAmigo } from '@app/renderer/src/componentes/PerfilDoAmigo'
import { BotaoLigar, ChamadaComAmigo, ChatComAmigo } from '@app/renderer/src/componentes/Voz'
import { conversaCom } from '@app/renderer/src/mensagens'
import { useAmigos } from '@app/renderer/src/useAmigos'
import type { Motor } from '../motor/motor'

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
  if (!amigo) return null
  return (
    <>
      <header>
        <button type="button" className="icone" aria-label="Voltar" onClick={aoVoltar}>
          <ArrowLeft aria-hidden size={24} />
        </button>
        <button type="button" className="abrir-perfil" title="Ver perfil" onClick={() => setVendo(true)}>
          <Foto key={amigo.avatar} pessoa={amigo} estado={amigo.estado} />
          <div>
            <h1>{amigo.nome}</h1>
            <p>{descreverAmigo(amigo)}</p>
          </div>
        </button>
        <BotaoLigar amigo={amigo} />
        <MenuDoAmigo amigo={amigo} aoConversar={() => {}} />
      </header>
      <ChamadaComAmigo amigo={amigo} />
      <ChatComAmigo amigo={amigo}>
        <Mensagens
          key={amigo.id}
          lugar={conversaCom(amigo)}
          novas={conversas.find((c) => c.amigo === amigo.id)?.novas ?? 0}
          aoFalhar={aoFalhar}
        />
      </ChatComAmigo>
      {vendo && <PerfilDoAmigo amigo={amigo} aoFechar={() => setVendo(false)} />}
    </>
  )
}
