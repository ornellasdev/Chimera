import { siSpotify } from 'simple-icons'
import type { Musica } from '../../../compartilhado/musica'
import { t } from '../../../compartilhado/idioma'

/**
 * A música, com a marca do Spotify e o link para ouvi-la lá, como pedem as regras dele. A marca fica em uma cor só,
 * porque o verde só pode ir sobre preto ou branco, e nunca com menos de 21 pixels:
 * https://developer.spotify.com/documentation/design
 */
export function MusicaDoSpotify({ musica, inteira = false }: { musica: Musica; inteira?: boolean }) {
  const texto = `${musica.nome} — ${musica.artista}`
  return (
    <button
      type="button"
      className={inteira ? 'musica inteira' : 'musica'}
      title={t('{texto}\nOuvir no Spotify', { texto })}
      aria-label={t('Ouvir no Spotify: {nome}, de {artista}', { nome: musica.nome, artista: musica.artista })}
      onClick={() => void window.kymera.ouvirMusica(musica)}
    >
      <svg aria-hidden width={inteira ? 24 : 21} height={inteira ? 24 : 21} viewBox="0 0 24 24" fill="currentColor">
        <path d={siSpotify.path} />
      </svg>
      {inteira ? (
        <span>
          <strong>{musica.nome}</strong>
          <span>{musica.artista}</span>
          <small>{t('Ouvir no Spotify')}</small>
        </span>
      ) : (
        <span>{texto}</span>
      )}
    </button>
  )
}
