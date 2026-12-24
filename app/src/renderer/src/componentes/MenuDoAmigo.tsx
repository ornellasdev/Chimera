import { Ellipsis } from 'lucide-react'
import { useState } from 'react'
import type { AmigoNaTela } from '../../../compartilhado/api'
import { useMeusServidores } from '../useServidores'
import { DialogoConvidarAmigo } from './Convites'
import { Dialogo } from './Dialogo'
import { Menu } from './Menu'
import { PerfilDoAmigo } from './PerfilDoAmigo'

interface Props {
  amigo: AmigoNaTela
  aoConversar: () => void
  /** Também abre com o botão direito em qualquer ponto da linha, ou com um toque longo no celular. */
  naLinha?: boolean
  /** Esconde o botão, onde só o botão direito abre o menu. */
  semBotao?: boolean
}

/** O que dá para fazer com um amigo, igual em todos os lugares em que ele aparece. */
export function MenuDoAmigo({ amigo, aoConversar, naLinha, semBotao }: Props) {
  const [aberto, setAberto] = useState<'perfil' | 'convidar' | 'desfazer' | null>(null)
  const { servidores } = useMeusServidores()
  const meus = servidores.filter((s) => s.papel === 'dono')
  const fechar = () => setAberto(null)
  return (
    <>
      <Menu nome={`Opções de ${amigo.nome}`} icone={<Ellipsis aria-hidden size={20} />} naLinha={naLinha} semBotao={semBotao}>
        <button type="button" onClick={() => setAberto('perfil')}>
          Ver perfil
        </button>
        {meus.length > 0 && (
          <button type="button" onClick={() => setAberto('convidar')}>
            Convidar para servidor
          </button>
        )}
        <button type="button" onClick={() => setAberto('desfazer')}>
          Desfazer amizade
        </button>
      </Menu>
      {aberto === 'perfil' && <PerfilDoAmigo amigo={amigo} aoFechar={fechar} />}
      {aberto === 'convidar' && (
        <DialogoConvidarAmigo amigo={amigo} servidores={meus} aoConvidar={aoConversar} aoFechar={fechar} />
      )}
      {aberto === 'desfazer' && (
        <Dialogo
          titulo={`Desfazer amizade com ${amigo.nome}?`}
          confirmar="Desfazer"
          perigo
          aoConfirmar={() => window.kymera.desfazerAmigo(amigo.id)}
          aoFechar={fechar}
        >
          <p>
            Vocês deixam de ver a situação um do outro e as mensagens, sem nenhum aviso. Para não receber outro pedido dessa
            pessoa, troque também o seu código em Adicionar amigo.
          </p>
        </Dialogo>
      )}
    </>
  )
}
