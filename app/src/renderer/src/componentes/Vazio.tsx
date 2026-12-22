import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

interface Props {
  icone: LucideIcon
  titulo: string
  texto: string
  children?: ReactNode
}

export function Vazio({ icone: Icone, titulo, texto, children }: Props) {
  return (
    <div className="vazio">
      <Icone aria-hidden size={32} strokeWidth={1.5} />
      <h2>{titulo}</h2>
      <p>{texto}</p>
      {children}
    </div>
  )
}
