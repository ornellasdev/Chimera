import { useGuardado } from '../useGuardado'

const CHAVE = 'ocultar-ip'

/** A escolha deste aparelho. Sem ela, a chamada vai direto, e os outros podem ver o IP. */
export const ipOculto = () => localStorage.getItem(CHAVE) === 'sim'

export const EXPLICACAO_DO_IP =
  'A chamada passa por um servidor no meio, então demora um pouco mais. Se ele falhar, ela não conecta. Vale a partir da próxima chamada.'

export function useIpOculto(): [boolean, (ocultar: boolean) => void] {
  const [valor, guardar] = useGuardado(CHAVE)
  return [valor === 'sim', (ocultar) => guardar(ocultar ? 'sim' : null)]
}
