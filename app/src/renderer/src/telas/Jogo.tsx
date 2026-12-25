import { ArrowLeft, CalendarPlus, CirclePlay, CloudCheck, ExternalLink, EyeOff, Pencil, Tag, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { BotaoFavorito } from '../componentes/BotaoFavorito'
import { BotaoJogar } from '../componentes/BotaoJogar'
import { RemoverJogo, RenomearJogo } from '../componentes/DialogosJogo'
import { Arte } from '../componentes/Imagens'
import { AbasDoJogo, type AbaDoJogo } from '../componentes/jogo/AbasDoJogo'
import type { JogoDeFora } from '../componentes/jogo/ForaDaBiblioteca'
import { VerTrailer } from '../componentes/jogo/Midia'
import { NOMES_DAS_LOJAS, formatarPreco } from '../formato'
import { usePagina } from '../usePagina'
import { usePartidas } from '../usePartidas'
import { useSaves } from '../useSaves'
import { DadosDoJogo } from './Inicio'
import { t } from '../../../compartilhado/idioma'

type Props = {
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
} & ({ jogo: JogoNaTela } | { jogo: null; deFora: JogoDeFora })

/** A página de um jogo da biblioteca ou, com `deFora`, de um da loja da Steam. */
export function Jogo({ aoVoltar, aoFalhar, ...quem }: Props) {
  const { jogo } = quem
  const appId = quem.jogo ? null : quem.deFora.appId
  const [aba, setAba] = useState<AbaDoJogo>('geral')
  const [comTrailer, setComTrailer] = useState(false)
  const titulo = useRef<HTMLHeadingElement>(null)
  const estado = usePagina(jogo?.id ?? null, appId)
  const { pagina } = estado
  const { criar } = usePartidas()
  const trailer = pagina?.trailers[0]
  const nome = quem.jogo ? quem.jogo.nome : quem.deFora.nome
  const save = useSaves()?.jogos.find((s) => s.jogo === jogo?.id && s.situacao === 'em-dia')
  // Só a Steam: o preço do GG.deals precisa do crédito ao lado, e ele fica na comparação.
  const naSteam = pagina?.edicoes[0]?.preco

  useEffect(() => titulo.current?.focus(), [])
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) aoVoltar()
    }
    // O botão lateral do mouse também volta.
    const mouse = (e: MouseEvent) => e.button === 3 && aoVoltar()
    window.addEventListener('keydown', tecla)
    window.addEventListener('mouseup', mouse)
    return () => {
      window.removeEventListener('keydown', tecla)
      window.removeEventListener('mouseup', mouse)
    }
  }, [aoVoltar])

  const verNaSteam = async () => {
    const resultado = await window.kymera.pagina.abrirFora({ tipo: 'steam', appId: appId! })
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  return (
    <>
      <section className={aba === 'geral' ? 'destaque do-jogo' : 'destaque do-jogo baixa'}>
        <Arte jogo={jogo ?? { id: `steam:${appId}`, nome, capa: pagina?.capa ?? null, arte: pagina?.arte ?? null }} />
        <button type="button" className="voltar" onClick={aoVoltar}>
          <ArrowLeft aria-hidden size={18} />
          {t('Voltar')}
        </button>
        <h1 ref={titulo} tabIndex={-1}>
          {nome}
        </h1>
        {jogo ? <DadosDoJogo jogo={jogo} /> : <p>{t('Fora da sua biblioteca')}</p>}
        <div className="acoes">
          {jogo ? (
            <BotaoJogar jogo={jogo} aoFalhar={aoFalhar} />
          ) : (
            <button type="button" className="principal" onClick={() => void verNaSteam()}>
              <ExternalLink aria-hidden size={18} />
              {t('Ver na Steam')}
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
          {jogo && <BotoesDaBiblioteca jogo={jogo} aoFalhar={aoFalhar} />}
        </div>
        {aba === 'geral'
          ? save && (
              <p className="selo-do-jogo">
                <CloudCheck aria-hidden size={18} />
                {t('Save guardado')}
              </p>
            )
          : naSteam &&
            aba !== 'comprar' && (
              <button type="button" className="selo-do-jogo" onClick={() => setAba('comprar')}>
                <Tag aria-hidden size={18} />{t('Na Steam: {preco}', { preco: formatarPreco(naSteam.centavos) })}
              </button>
            )}
      </section>
      <AbasDoJogo jogo={jogo} estado={estado} aba={aba} aoMudarAba={setAba} aoFalhar={aoFalhar} />
      {trailer && comTrailer && <VerTrailer trailer={trailer} aoFechar={() => setComTrailer(false)} />}
    </>
  )
}

function BotoesDaBiblioteca({ jogo, aoFalhar }: { jogo: JogoNaTela; aoFalhar: (erro: string) => void }) {
  const [dialogo, setDialogo] = useState<'renomear' | 'remover' | null>(null)
  const loja = NOMES_DAS_LOJAS[jogo.origem]
  const remover = loja ? t('Ocultar') : t('Remover')
  return (
    <>
      <BotaoFavorito jogo={jogo} aoFalhar={aoFalhar} />
      {!loja && (
        <button
          type="button"
          className="icone"
          aria-label={t('Renomear {nome}', { nome: jogo.nome })}
          title={t('Renomear')}
          onClick={() => setDialogo('renomear')}
        >
          <Pencil aria-hidden size={18} />
        </button>
      )}
      <button
        type="button"
        className="icone"
        aria-label={`${remover} ${jogo.nome}`}
        title={jogo.rodando ? t('Feche o jogo antes de remover') : remover}
        disabled={jogo.rodando}
        onClick={() => setDialogo('remover')}
      >
        {loja ? <EyeOff aria-hidden size={18} /> : <Trash2 aria-hidden size={18} />}
      </button>
      {dialogo === 'renomear' && <RenomearJogo jogo={jogo} aoFechar={() => setDialogo(null)} />}
      {dialogo === 'remover' && <RemoverJogo jogo={jogo} aoFechar={() => setDialogo(null)} />}
    </>
  )
}
