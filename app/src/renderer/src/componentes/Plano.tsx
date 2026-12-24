import { Crown, ShieldCheck } from 'lucide-react'
import type { ContaNaTela, Plano } from '../../../compartilhado/api'

export const NOMES_DOS_PLANOS: Record<Plano, string> = { lite: 'Kymera+ Lite', plus: 'Kymera+', pro: 'Kymera Pro' }

const dia = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')

export const descreverAssinatura = ({ plano, ate }: NonNullable<ContaNaTela['assinatura']>) =>
  `${NOMES_DOS_PLANOS[plano]}${ate ? ` até ${dia(ate)}` : ''}`

/** O plano e o papel na plataforma, no perfil da própria pessoa. */
export function Selos({ conta: { administra, assinatura } }: { conta: Pick<ContaNaTela, 'administra' | 'assinatura'> }) {
  // O plano guardado pode ter vencido com o Kymera fechado.
  const vale = assinatura && (assinatura.ate === null || Date.parse(assinatura.ate) > Date.now())
  if (!administra && !vale) return null
  return (
    <p className="selos">
      {administra && (
        <span className="selo">
          <ShieldCheck aria-hidden size={16} />
          Administração
        </span>
      )}
      {vale && (
        <span className="selo plano">
          <Crown aria-hidden size={16} />
          {descreverAssinatura(assinatura)}
        </span>
      )}
    </p>
  )
}
