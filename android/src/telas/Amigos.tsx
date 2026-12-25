import { CalendarDays, Gamepad2, UserPlus } from 'lucide-react'
import { useState } from 'react'
import type { ConversaNaTela } from '@app/compartilhado/api'
import { AdicionarAmigo } from '@app/renderer/src/componentes/AdicionarAmigo'
import { ListaAmigos } from '@app/renderer/src/componentes/ListaAmigos'
import { useAmigos } from '@app/renderer/src/useAmigos'
import { Cabecalho } from '../Cabecalho'
import { t } from '@app/compartilhado/idioma'

interface Props {
  conversas: ConversaNaTela[]
  aoConversar: (amigo: string) => void
  abrirPartidas: () => void
  abrirComuns: () => void
  aoFalhar: (erro: string) => void
}

export function Amigos({ conversas, aoConversar, abrirPartidas, abrirComuns, aoFalhar }: Props) {
  const amigos = useAmigos()
  const [adicionando, setAdicionando] = useState(false)
  const online = amigos?.amigos.filter((a) => a.estado !== 'offline').length ?? 0
  return (
    <>
      <Cabecalho titulo={t('Amigos')} detalhe={online > 0 ? t('{online} online', { online }) : undefined}>
        <button type="button" className="icone" aria-label={t('Adicionar amigo')} onClick={() => setAdicionando(true)}>
          <UserPlus aria-hidden size={24} />
        </button>
      </Cabecalho>
      <div className="atalhos-dos-amigos">
        <button type="button" className="secundario" onClick={abrirPartidas}>
          <CalendarDays aria-hidden size={20} />
          {t('Partidas')}
        </button>
        <button type="button" className="secundario" onClick={abrirComuns}>
          <Gamepad2 aria-hidden size={20} />
          {t('Jogos em comum')}
        </button>
      </div>
      {!amigos || amigos.situacao === 'carregando' ? (
        <p className="nota" role="status">
          {t('Buscando os amigos…')}
        </p>
      ) : (
        <ListaAmigos amigos={amigos} conversas={conversas} aoConversar={aoConversar} aoFalhar={aoFalhar} />
      )}
      {adicionando && <AdicionarAmigo codigo={amigos?.codigo ?? ''} aoFechar={() => setAdicionando(false)} />}
    </>
  )
}
