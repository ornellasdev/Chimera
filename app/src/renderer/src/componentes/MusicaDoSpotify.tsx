import { siSpotify } from 'simple-icons'
import type { Musica } from '../../../compartilhado/musica'
import { t } from '../../../compartilhado/idioma'

/**
 * A música, com a marca do Spotify e o link para ouvi-la lá, como pedem as regras dele. A marca fica em uma cor só,
 * porque o verde só pode ir sobre preto ou branco, e nunca com menos de 21 pixels:
 * https://developer.spotify.com/documentation/design
 */
export function MusicaDoSpotify({ musica, forma = 'linha' }: { musica: Musica; forma?: 'linha' | 'inteira' | 'bloco' }) {
  const lado = forma === 'linha' ? 21 : 24
  const texto = `${musica.nome} — ${musica.artista}`
  const marca = (
    <svg aria-hidden width={lado} height={lado} viewBox="0 0 24 24" fill="currentColor">
      <path d={siSpotify.path} />
    </svg>
  )
  return (
    <button
      type="button"
      className={{ linha: 'musica', inteira: 'musica inteira', bloco: 'bloco-do-perfil' }[forma]}
      title={t('{texto}\nOuvir no Spotify', { texto })}
      aria-label={t('Ouvir no Spotify: {nome}, de {artista}', { nome: musica.nome, artista: musica.artista })}
      onClick={() => void window.kymera.ouvirMusica(musica)}
    >
      {forma === 'bloco' ? <span className="figura">{marca}</span> : marca}
      {forma === 'linha' ? (
        <span>{texto}</span>
      ) : (
        <span>
          {forma === 'bloco' && <small>{t('Escutando no Spotify')}</small>}
          <strong>{musica.nome}</strong>
          <span>{musica.artista}</span>
          {forma === 'inteira' && <small>{t('Ouvir no Spotify')}</small>}
        </span>
      )}
    </button>
  )
}
