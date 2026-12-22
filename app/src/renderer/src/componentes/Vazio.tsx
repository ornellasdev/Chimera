import type { LucideIcon } from 'lucide-react'

interface Props {
  icone: LucideIcon
  titulo: string
  texto: string
}

export function Vazio({ icone: Icone, titulo, texto }: Props) {
  return (
    <div className="vazio">
      <Icone aria-hidden size={32} strokeWidth={1.5} />
      <h2>{titulo}</h2>
      <p>{texto}</p>
    </div>
  )
}
