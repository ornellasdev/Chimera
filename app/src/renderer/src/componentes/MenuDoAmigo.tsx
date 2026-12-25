import { Ellipsis } from 'lucide-react'
import { useState } from 'react'
import type { AmigoNaTela } from '../../../compartilhado/api'
import { usePartidas } from '../usePartidas'
import { useMeusServidores } from '../useServidores'
import { DialogoConvidarAmigo } from './Convites'
import { Dialogo } from './Dialogo'
import { Menu } from './Menu'
import { PerfilDoAmigo } from './PerfilDoAmigo'
import { OpcoesDeProtecao } from './Protecao'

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
  const { jogos, criar } = usePartidas()
  // O jogo que o amigo está jogando só serve se a pessoa também o tiver.
  const jogo = jogos.find((j) => j.nome === amigo.jogo?.nome)?.nome
  const meus = servidores.filter((s) => s.papel === 'dono')
  const fechar = () => setAberto(null)
  return (
    <>
      <Menu nome={`Opções de ${amigo.nome}`} icone={<Ellipsis aria-hidden size={20} />} naLinha={naLinha} semBotao={semBotao}>
        <button type="button" onClick={() => setAberto('perfil')}>
          Ver perfil
        </button>
        <button type="button" onClick={() => criar({ amigos: [amigo.id], jogo })}>
          Convidar para jogar
        </button>
        {meus.length > 0 && (
          <button type="button" onClick={() => setAberto('convidar')}>
            Convidar para servidor
          </button>
        )}
        <button type="button" onClick={() => setAberto('desfazer')}>
          Desfazer amizade
        </button>
        <OpcoesDeProtecao pessoa={amigo} />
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
            pessoa, use Bloquear.
          </p>
        </Dialogo>
      )}
    </>
  )
}
