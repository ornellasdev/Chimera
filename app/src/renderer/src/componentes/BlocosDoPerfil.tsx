import { Gamepad2 } from 'lucide-react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { t } from '../../../compartilhado/idioma'
import type { Musica } from '../../../compartilhado/musica'
import { formatarUltimaVez } from '../formato'
import { jogadosRecentemente } from '../jogos'
import { MusicaDoSpotify } from './MusicaDoSpotify'

/** O jogo e a música, lado a lado. O que não existe não ocupa lugar. */
export function BlocosDoPerfil({ jogos, musica }: { jogos: JogoNaTela[]; musica: Musica | null | undefined }) {
  const aberto = jogos.find((j) => j.rodando)
  const jogo = aberto ?? jogadosRecentemente(jogos)[0]
  if (!jogo && !musica) return null
  return (
    <div className="blocos-do-perfil">
      {jogo && (
        <div className={aberto ? 'bloco-do-perfil jogando' : 'bloco-do-perfil'}>
          <span className="figura">
            <Gamepad2 aria-hidden size={24} />
          </span>
          <span>
            <small>{aberto ? t('Jogando agora') : t('Jogou por último')}</small>
            <strong>{jogo.nome}</strong>
            {!aberto && <span>{formatarUltimaVez(jogo.ultimaVez)}</span>}
          </span>
        </div>
      )}
      {musica && <MusicaDoSpotify musica={musica} forma="bloco" />}
    </div>
  )
}
