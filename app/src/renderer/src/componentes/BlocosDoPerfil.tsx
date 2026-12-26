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
  return <Blocos aberto={aberto} ultimo={aberto ? undefined : jogadosRecentemente(jogos)[0]} musica={musica} />
}

interface PropsDosBlocos {
  aberto: { nome: string; noCelular?: boolean } | null | undefined
  ultimo?: Pick<JogoNaTela, 'nome' | 'ultimaVez'>
  musica: Musica | null | undefined
}

/** Também serve ao perfil de um amigo, que só conta o jogo aberto. */
export function Blocos({ aberto, ultimo, musica }: PropsDosBlocos) {
  const jogo = aberto ?? ultimo
  if (!jogo && !musica) return null
  return (
    <div className="blocos-do-perfil">
      {jogo && (
        <div className={aberto ? 'bloco-do-perfil jogando' : 'bloco-do-perfil'}>
          <span className="figura">
            <Gamepad2 aria-hidden size={24} />
          </span>
          <span>
            <small>
              {aberto ? t('Jogando agora') : t('Jogou por último')}
              {aberto?.noCelular && t(' no celular')}
            </small>
            <strong>{jogo.nome}</strong>
            {!aberto && ultimo && <span>{formatarUltimaVez(ultimo.ultimaVez)}</span>}
          </span>
        </div>
      )}
      {musica && <MusicaDoSpotify musica={musica} forma="bloco" />}
    </div>
  )
}
