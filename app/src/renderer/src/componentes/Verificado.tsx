import { BadgeCheck, ShieldCheck } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import type { CaraDoServidor, PessoaNaTela, Verificacao } from '../../../compartilhado/api'
import { useGatilho } from '../miniPerfil'

/** O que o selo confirma: uma pessoa, a equipe ou um servidor. */
export type Selo = Verificacao | 'oficial'

export const NOMES_DOS_SELOS: Record<Selo, string> = {
  criador: 'Criador de conteúdo verificado',
  personalidade: 'Personalidade verificada',
  staff: 'Staff da Kymera',
  oficial: 'Servidor oficial'
}

/** A Staff tem um desenho só dela, para não depender da cor. `solto` quando o nome do selo já está escrito ao lado. */
export function Verificado({ selo, solto, size = 16 }: { selo: Selo; solto?: boolean; size?: number }) {
  const Icone = selo === 'staff' ? ShieldCheck : BadgeCheck
  const nome = NOMES_DOS_SELOS[selo]
  const icone = <Icone aria-hidden size={size} className={`verificado ${selo}`} />
  if (solto) return icone
  return (
    <span className="lugar-do-selo" role="img" aria-label={nome} title={nome}>
      {icone}
    </span>
  )
}

/** Um nome com o selo ao lado. Um nome comprido é cortado antes do selo, que continua à vista. */
function ComSelo({ selo, size, gatilho, children }: { selo: Selo | null; size?: number; gatilho?: ComponentProps<'span'>; children: ReactNode }) {
  // Um selo que esta versão ainda não conhece não aparece.
  if (!selo || !Object.hasOwn(NOMES_DOS_SELOS, selo)) return gatilho ? <span {...gatilho}>{children}</span> : children
  return (
    <span className="com-selo" {...gatilho}>
      {/* O espaço separa o nome do selo para o leitor de tela. */}
      <span>{children}</span>{' '}
      <Verificado selo={selo} size={size} />
    </span>
  )
}

export function NomeDaPessoa({ pessoa, size }: { pessoa: PessoaNaTela; size?: number }) {
  return (
    <ComSelo selo={pessoa.verificacao ?? null} size={size} gatilho={useGatilho(pessoa)}>
      {pessoa.nome}
    </ComSelo>
  )
}

export function NomeDoServidor({ servidor, size }: { servidor: Pick<CaraDoServidor, 'nome'> & { oficial?: boolean }; size?: number }) {
  return (
    <ComSelo selo={servidor.oficial ? 'oficial' : null} size={size}>
      {servidor.nome}
    </ComSelo>
  )
}
