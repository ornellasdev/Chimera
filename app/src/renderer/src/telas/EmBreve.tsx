import { MessagesSquare, Save, type LucideIcon } from 'lucide-react'
import { Vazio } from '../componentes/Vazio'

const TEXTOS: Record<'social' | 'saves', { icone: LucideIcon; nome: string; titulo: string; texto: string }> = {
  social: {
    icone: MessagesSquare,
    nome: 'Social',
    titulo: 'Os servidores ainda não abriram',
    texto: 'Conversas, servidores e salas de voz vão ficar aqui. Seus amigos já estão na coluna ao lado.'
  },
  saves: {
    icone: Save,
    nome: 'Saves',
    titulo: 'Seus saves vão ficar aqui',
    texto: 'O backup no seu Google Drive ainda não está pronto. Por enquanto, nada é copiado.'
  }
}

/** Áreas que já têm lugar no aplicativo, mas ainda não funcionam. */
export function EmBreve({ area }: { area: keyof typeof TEXTOS }) {
  const { icone, nome, titulo, texto } = TEXTOS[area]
  return (
    <>
      <header className="cabecalho">
        <h1>{nome}</h1>
      </header>
      <Vazio icone={icone} titulo={titulo} texto={texto} />
    </>
  )
}
