import { ChevronLeft, ChevronRight, CirclePlay, ImageOff } from 'lucide-react'
import { useState } from 'react'
import type { PaginaNaTela, TrailerNaTela } from '../../../../compartilhado/api'
import { contar } from '../../formato'
import { Vazio } from '../Vazio'
import { Janela } from './Janela'

export function VerTrailer({ trailer, aoFechar }: { trailer: TrailerNaTela; aoFechar: () => void }) {
  const [falhou, setFalhou] = useState(false)
  return (
    <Janela titulo={trailer.nome} aoFechar={aoFechar}>
      {falhou ? (
        <p className="erro" role="alert">
          O vídeo não abriu. Confira a internet e tente de novo.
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
  const [comAdultas, setComAdultas] = useState(false)
  const adultas = capturas.filter((c) => c.adulta).length
  const visiveis = comAdultas ? capturas : capturas.filter((c) => !c.adulta)
  const captura = aberta === null ? undefined : visiveis[aberta]
  const andar = (passo: number) => setAberta((a) => a === null ? a : (a + passo + visiveis.length) % visiveis.length)

  if (trailers.length === 0 && capturas.length === 0) {
    return <Vazio icone={ImageOff} titulo="Sem imagens" texto="A loja da Steam não tem imagens nem vídeos deste jogo." />
  }
  return (
    <>
      {trailers.length > 0 && (
        <section className="secao larga">
          <h2>Trailers</h2>
          <ul className="grade-de-midia">
            {trailers.map((t) => (
              <li key={t.video}>
                <button type="button" onClick={() => setTrailer(t)}>
                  <span className="quadro-de-midia">
                    {t.imagem && <img src={t.imagem} alt="" loading="lazy" />}
                    <CirclePlay aria-hidden size={44} strokeWidth={1.5} />
                  </span>
                  <span className="so-leitor">Ver o vídeo </span>
                  {t.nome}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {capturas.length > 0 && (
        <section className="secao larga">
          <h2>Capturas de tela</h2>
          {visiveis.length > 0 && (
            <ul className="grade-de-midia">
              {visiveis.map((c, i) => (
                <li key={c.inteira}>
                  <button type="button" aria-label={`Ampliar a captura ${i + 1}`} onClick={() => setAberta(i)}>
                    <span className="quadro-de-midia">
                      <img src={c.miniatura} alt="" loading="lazy" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {adultas > 0 && !comAdultas && (
            <div className="nota">
              <p>A Steam marcou {contar(adultas, 'captura', 'capturas')} como conteúdo para maiores de 18 anos.</p>
              <button type="button" className="secundario mostrar" onClick={() => setComAdultas(true)}>
                Tenho 18 anos ou mais, mostrar
              </button>
            </div>
          )}
        </section>
      )}
      <p className="nota">Imagens e vídeos da loja da Steam.</p>
      {trailer && <VerTrailer trailer={trailer} aoFechar={() => setTrailer(null)} />}
      {captura && (
        <Janela
          titulo={`${nome} · ${aberta! + 1} de ${visiveis.length}`}
          aoFechar={() => setAberta(null)}
          aoTeclar={(tecla) => {
            if (tecla === 'ArrowLeft') andar(-1)
            if (tecla === 'ArrowRight') andar(1)
          }}
        >
          <img key={captura.inteira} src={captura.inteira} alt={`Captura de tela de ${nome}`} />
          {visiveis.length > 1 && (
            <div className="passar">
              <button type="button" className="icone" aria-label="Captura anterior" onClick={() => andar(-1)}>
                <ChevronLeft aria-hidden size={26} />
              </button>
              <button type="button" className="icone" aria-label="Próxima captura" onClick={() => andar(1)}>
                <ChevronRight aria-hidden size={26} />
              </button>
            </div>
          )}
        </Janela>
      )}
    </>
  )
}
