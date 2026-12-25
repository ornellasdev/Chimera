import { useGuardado } from '../useGuardado'
import { t } from '../../../compartilhado/idioma'

const CHAVE = 'ocultar-ip'

const oculto = (escolha: string | null) => escolha !== 'nao'

/** A escolha deste aparelho. O IP só aparece para os outros se a pessoa desligar a opção. */
export const ipOculto = () => oculto(localStorage.getItem(CHAVE))

export const EXPLICACAO_DO_IP =
  t('A chamada passa por um servidor no meio, então demora um pouco mais. Se ele falhar, ela não conecta. Sem isto, quem estiver na chamada pode ver o seu IP. Vale a partir da próxima.')

export function useIpOculto(): [boolean, (ocultar: boolean) => void] {
  const [valor, guardar] = useGuardado(CHAVE)
  return [oculto(valor), (ocultar) => guardar(ocultar ? null : 'nao')]
}
