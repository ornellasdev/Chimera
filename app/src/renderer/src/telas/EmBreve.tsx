import { Save, Server, type LucideIcon } from 'lucide-react'
import { Vazio } from '../componentes/Vazio'

const TEXTOS: Record<'servidores' | 'saves', { icone: LucideIcon; nome: string; titulo: string; texto: string }> = {
  servidores: {
    icone: Server,
    nome: 'Servidores',
    titulo: 'Os servidores ainda não abriram',
    texto: 'Os servidores, com canais e salas de voz, vão ficar aqui. As conversas com amigos já funcionam em Social.'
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
