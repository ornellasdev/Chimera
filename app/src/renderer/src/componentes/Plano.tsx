import { Crown } from 'lucide-react'
import type { ContaNaTela, Plano } from '../../../compartilhado/api'

export const NOMES_DOS_PLANOS: Record<Plano, string> = { lite: 'Kymera+ Lite', plus: 'Kymera+', pro: 'Kymera Pro' }

const dia = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')

export const descreverAssinatura = ({ plano, ate }: NonNullable<ContaNaTela['assinatura']>) =>
  `${NOMES_DOS_PLANOS[plano]}${ate ? ` até ${dia(ate)}` : ''}`

/** O plano, só no perfil da própria pessoa. */
export function SeloDoPlano({ assinatura }: Pick<ContaNaTela, 'assinatura'>) {
  // O plano guardado pode ter vencido com o Kymera fechado.
  if (!assinatura || (assinatura.ate !== null && Date.parse(assinatura.ate) <= Date.now())) return null
  return (
    <p className="selos">
      <span className="selo">
        <Crown aria-hidden size={16} />
        {descreverAssinatura(assinatura)}
      </span>
    </p>
  )
}
