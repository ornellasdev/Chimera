import { ArrowLeft } from 'lucide-react'
import { useEffect } from 'react'
import type { ConversaNaTela } from '@app/compartilhado/api'
import { Conversa as Mensagens } from '@app/renderer/src/componentes/Conversa'
import { descreverAmigo, Foto } from '@app/renderer/src/componentes/ListaAmigos'
import { BotaoLigar, ChamadaComAmigo } from '@app/renderer/src/componentes/Voz'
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
        <Foto key={amigo.avatar} pessoa={amigo} estado={amigo.estado} />
        <div>
          <h1>{amigo.nome}</h1>
          <p>{descreverAmigo(amigo)}</p>
        </div>
        <BotaoLigar amigo={amigo} />
      </header>
      <ChamadaComAmigo amigo={amigo} />
      <Mensagens
        key={amigo.id}
        lugar={conversaCom(amigo)}
        novas={conversas.find((c) => c.amigo === amigo.id)?.novas ?? 0}
        aoFalhar={aoFalhar}
      />
    </>
  )
}
