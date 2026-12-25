import { ChevronsLeft, ChevronsRight, LogIn, UserPlus, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { AmigosNaTela, ConversaNaTela } from '../../../compartilhado/api'
import { AdicionarAmigo } from './AdicionarAmigo'
import { ListaAmigos } from './ListaAmigos'
import { Vazio } from './Vazio'
import { t } from '../../../compartilhado/idioma'

interface Props {
  /** `null` para quem não entrou na conta. */
  amigos: AmigosNaTela | null
  conversas: ConversaNaTela[]
  aoConversar: (amigo: string) => void
  abrirPerfil: () => void
  aoFalhar: (erro: string) => void
  fechado: boolean
  aoAlternar: () => void
  /** O painel de voz, que fica embaixo dos amigos. */
  children: ReactNode
}

/** Amigos, e o espaço dos grupos. Nada aqui é inventado enquanto eles não existem. */
export function PainelAmigos(props: Props) {
  const { amigos, conversas, aoConversar, abrirPerfil, aoFalhar, fechado, aoAlternar } = props
  const [adicionando, setAdicionando] = useState(false)
  const Seta = fechado ? ChevronsLeft : ChevronsRight
  const botao = (
    <button
      type="button"
      className="icone"
      aria-label={fechado ? t('Mostrar amigos') : t('Esconder amigos')}
      aria-expanded={!fechado}
      title={fechado ? t('Mostrar amigos') : t('Esconder amigos')}
      onClick={aoAlternar}
    >
      <Seta aria-hidden size={20} />
    </button>
  )
  if (fechado) return <aside className="amigos fechado">{botao}</aside>
  return (
    <aside className="amigos" aria-labelledby="titulo-amigos">
      <header>
        <h2 id="titulo-amigos">{t('Amigos')}</h2>
        {amigos && (
          <button
            type="button"
            className="icone"
            aria-label={t('Adicionar amigo')}
            title={t('Adicionar amigo')}
            onClick={() => setAdicionando(true)}
          >
            <UserPlus aria-hidden size={22} />
          </button>
        )}
        {botao}
      </header>
      {amigos ? (
        <ListaAmigos amigos={amigos} conversas={conversas} aoConversar={aoConversar} aoFalhar={aoFalhar} />
      ) : (
        <Vazio icone={Users} titulo={t('Seus amigos ficam aqui')} texto={t('Entre na sua conta para adicionar alguém.')}>
          <div className="acoes">
            <button type="button" className="secundario" onClick={abrirPerfil}>
              <LogIn aria-hidden size={18} />
              {t('Ir para o perfil')}
            </button>
          </div>
        </Vazio>
      )}
      {amigos && adicionando && (
        <AdicionarAmigo codigo={amigos.codigo} aoFechar={() => setAdicionando(false)} />
      )}
      <section>
        <h2>{t('Grupos')}</h2>
        <p>{t('Você ainda não está em nenhum grupo.')}</p>
      </section>
      {props.children}
    </aside>
  )
}
