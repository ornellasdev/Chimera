import type { Conquistas } from '../../../compartilhado/api'

/** Barra de conquistas feitas. O texto fica com quem a usa. */
export function Progresso({ feitas, total }: Conquistas) {
  return (
    <span className="progresso" aria-hidden>
      <span style={{ width: `${(feitas / total) * 100}%` }} />
    </span>
  )
}
