import { Box, FolderPlus, Joystick } from 'lucide-react'
import { siEpicgames, siGogdotcom, siSteam } from 'simple-icons'
import type { JogoNaTela } from '../../../compartilhado/api'

const DESENHOS = { steam: siSteam, epic: siEpicgames, gog: siGogdotcom }

/** Marca da loja de onde o jogo vem. */
export function IconeLoja({ origem, size = 18 }: { origem: JogoNaTela['origem']; size?: number }) {
  if (origem === 'emulador') return <Joystick aria-hidden size={size} />
  if (origem === 'recomp') return <Box aria-hidden size={size} />
  if (origem === 'manual') return <FolderPlus aria-hidden size={size} />
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d={DESENHOS[origem].path} />
    </svg>
  )
}
