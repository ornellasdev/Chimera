import { ChevronLeft, ChevronRight, CirclePlay, ImageOff } from 'lucide-react'
import { useState } from 'react'
import type { PaginaNaTela, TrailerNaTela } from '../../../../compartilhado/api'
import { Vazio } from '../Vazio'
import { Janela } from './Janela'
import { t } from '../../../../compartilhado/idioma'

export function VerTrailer({ trailer, aoFechar }: { trailer: TrailerNaTela; aoFechar: () => void }) {
  const [falhou, setFalhou] = useState(false)
  return (
    <Janela titulo={trailer.nome} aoFechar={aoFechar}>
      {falhou ? (
        <p className="erro" role="alert">
          {t('O vídeo não abriu. Confira a internet e tente de novo.')}
        </p>
      ) : (
        <video src={trailer.video} poster={trailer.imagem ?? undefined} controls autoPlay onError={() => setFalhou(true)} />
      )}
    </Janela>
  )
}

export function Midia({ pagina: { nome, trailers, capturas } }: { pagina: PaginaNaTela }) {
  const [trailer, setTrailer] = useState<TrailerNaTela | null>(null)
  const [aberta, setAberta] = useState<number | null>(null)
  const captura = aberta === null ? undefined : capturas[aberta]
  const andar = (passo: number) => setAberta((a) => a === null ? a : (a + passo + capturas.length) % capturas.length)

  if (trailers.length === 0 && capturas.length === 0) {
    return <Vazio icone={ImageOff} titulo={t('Sem imagens')} texto={t('A loja da Steam não tem imagens nem vídeos deste jogo.')} />
  }
  return (
    <>
      {trailers.length > 0 && (
        <section className="secao larga">
          <h2>Trailers</h2>
          <ul className="grade-de-midia">
            {trailers.map((video) => (
              <li key={video.video}>
                <button type="button" onClick={() => setTrailer(video)}>
                  <span className="quadro-de-midia">
                    {video.imagem && <img src={video.imagem} alt="" loading="lazy" />}
                    <CirclePlay aria-hidden size={44} strokeWidth={1.5} />
                  </span>
                  <span className="so-leitor">{t('Ver o vídeo')} </span>
                  {video.nome}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {capturas.length > 0 && (
        <section className="secao larga">
          <h2>{t('Capturas de tela')}</h2>
          <ul className="grade-de-midia">
            {capturas.map((c, i) => (
              <li key={c.inteira}>
                <button type="button" aria-label={t('Ampliar a captura {i}', { i: i + 1 })} onClick={() => setAberta(i)}>
                  <span className="quadro-de-midia">
                    <img src={c.miniatura} alt="" loading="lazy" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="nota">{t('Imagens e vídeos da loja da Steam.')}</p>
      {trailer && <VerTrailer trailer={trailer} aoFechar={() => setTrailer(null)} />}
      {captura && (
        <Janela
          titulo={t('{nome} · {aberta} de {quantos}', { nome, aberta: aberta! + 1, quantos: capturas.length })}
          aoFechar={() => setAberta(null)}
          aoTeclar={(tecla) => {
            if (tecla === 'ArrowLeft') andar(-1)
            if (tecla === 'ArrowRight') andar(1)
          }}
        >
          <img key={captura.inteira} src={captura.inteira} alt={t('Captura de tela de {nome}', { nome })} />
          {capturas.length > 1 && (
            <div className="passar">
              <button type="button" className="icone" aria-label={t('Captura anterior')} onClick={() => andar(-1)}>
                <ChevronLeft aria-hidden size={26} />
              </button>
              <button type="button" className="icone" aria-label={t('Próxima captura')} onClick={() => andar(1)}>
                <ChevronRight aria-hidden size={26} />
              </button>
            </div>
          )}
        </Janela>
      )}
    </>
  )
}
