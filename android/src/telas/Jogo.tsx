import { CalendarPlus, CirclePlay, ExternalLink, Tag } from 'lucide-react'
import { useState } from 'react'
import type { JogoNaTela } from '@app/compartilhado/api'
import { BotaoFavorito } from '@app/renderer/src/componentes/BotaoFavorito'
import { Arte } from '@app/renderer/src/componentes/Imagens'
import { AbasDoJogo, type AbaDoJogo } from '@app/renderer/src/componentes/jogo/AbasDoJogo'
import type { JogoDeFora } from '@app/renderer/src/componentes/jogo/ForaDaBiblioteca'
import { VerTrailer } from '@app/renderer/src/componentes/jogo/Midia'
import { formatarPreco } from '@app/renderer/src/formato'
import { DadosDoJogo } from '@app/renderer/src/telas/Inicio'
import { usePagina } from '@app/renderer/src/usePagina'
import { usePartidas } from '@app/renderer/src/usePartidas'
import { Cabecalho } from '../Cabecalho'
import { t } from '@app/compartilhado/idioma'

type Props = {
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
} & ({ jogo: JogoNaTela } | { jogo: null; deFora: JogoDeFora })

/** A página de um jogo da biblioteca ou, com `deFora`, de um da loja da Steam. */
export function Jogo({ aoVoltar, aoFalhar, ...quem }: Props) {
  const { jogo } = quem
  const appId = quem.jogo ? null : quem.deFora.appId
  const nome = quem.jogo ? quem.jogo.nome : quem.deFora.nome
  const [aba, setAba] = useState<AbaDoJogo>('geral')
  const [comTrailer, setComTrailer] = useState(false)
  const estado = usePagina(jogo?.id ?? null, appId)
  const { pagina } = estado
  const { criar } = usePartidas()
  const trailer = pagina?.trailers[0]
  // Só a Steam: o preço do GG.deals precisa do crédito ao lado, e ele fica na comparação.
  const naSteam = pagina?.edicoes[0]?.preco
  const noComputador = jogo !== null && jogo.origem !== 'steam'
  const abrir = async () => {
    const resultado = jogo
      ? await window.kymera.abrirJogo(jogo.id)
      : await window.kymera.pagina.abrirFora({ tipo: 'steam', appId: appId! })
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  return (
    <article className={aba === 'geral' ? 'jogo' : 'jogo baixo'}>
      <Arte jogo={jogo ?? { id: `steam:${appId}`, nome, capa: pagina?.capa ?? null, arte: pagina?.arte ?? null }} />
      <Cabecalho titulo={nome} aoVoltar={aoVoltar} />
      <div>
        {jogo ? <DadosDoJogo jogo={jogo} /> : <p className="nota">{t('Fora da sua biblioteca')}</p>}
        <div className="acoes">
          {noComputador ? (
            <p className="nota">{t('Este jogo fica no seu computador.')}</p>
          ) : (
            <button type="button" className="principal" onClick={abrir}>
              <ExternalLink aria-hidden size={18} />
              {t('Abrir na Steam')}
            </button>
          )}
          {trailer && (
            <button type="button" className="secundario" onClick={() => setComTrailer(true)}>
              <CirclePlay aria-hidden size={18} />
              Trailer
            </button>
          )}
          <button type="button" className="secundario" onClick={() => criar({ jogo: nome })}>
            <CalendarPlus aria-hidden size={18} />
            {t('Criar partida')}
          </button>
          {jogo && <BotaoFavorito jogo={jogo} aoFalhar={aoFalhar} />}
        </div>
        {/* A visão geral e a comparação já mostram os preços. */}
        {naSteam && aba !== 'geral' && aba !== 'comprar' && (
          <button type="button" className="a-partir-de" onClick={() => setAba('comprar')}>
            <Tag aria-hidden size={18} />{t('Na Steam: {preco}', { preco: formatarPreco(naSteam.centavos) })}
          </button>
        )}
      </div>
      <AbasDoJogo jogo={jogo} estado={estado} aba={aba} aoMudarAba={setAba} aoFalhar={aoFalhar} />
      {trailer && comTrailer && <VerTrailer trailer={trailer} aoFechar={() => setComTrailer(false)} />}
    </article>
  )
}
