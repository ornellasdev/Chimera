/** Uma música do Spotify. */
export interface Musica {
  nome: string
  artista: string
  /** Número dela no Spotify. O Windows não o informa. */
  faixa: string | null
}

/** Onde ouvir a música. Sem o número, abre a busca. */
export const enderecoDaMusica = ({ nome, artista, faixa }: Musica) =>
  faixa && /^[A-Za-z0-9]{22}$/.test(faixa)
    ? `https://open.spotify.com/track/${faixa}`
    : `https://open.spotify.com/search/${encodeURIComponent(`${nome} ${artista}`)}`
