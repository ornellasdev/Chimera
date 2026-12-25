import { Crown, ShieldCheck } from 'lucide-react'
import type { ContaNaTela, Plano } from '../../../compartilhado/api'
import { NOMES_DOS_SELOS, Verificado } from './Verificado'

export const NOMES_DOS_PLANOS: Record<Plano, string> = { lite: 'Kymera+ Lite', plus: 'Kymera+', pro: 'Kymera Pro' }

const dia = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')

export const descreverAssinatura = ({ plano, ate }: NonNullable<ContaNaTela['assinatura']>) =>
  `${NOMES_DOS_PLANOS[plano]}${ate ? ` até ${dia(ate)}` : ''}`

/** A verificação, que todos veem, e o plano e o papel na plataforma, só no perfil da própria pessoa. */
export function Selos({ conta: { administra, assinatura, verificacao } }: { conta: Partial<Pick<ContaNaTela, 'administra' | 'assinatura' | 'verificacao'>> }) {
  // O plano guardado pode ter vencido com o Kymera fechado.
  const vale = assinatura && (assinatura.ate === null || Date.parse(assinatura.ate) > Date.now())
  const selo = verificacao && Object.hasOwn(NOMES_DOS_SELOS, verificacao) ? verificacao : null
  if (!administra && !vale && !selo) return null
  return (
    <p className="selos">
      {selo && (
        <span className="selo">
          <Verificado selo={selo} solto />
          {NOMES_DOS_SELOS[selo]}
        </span>
      )}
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
