import { ArrowRight, Store } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { AnalisesNaTela, JogoNaTela, LugarFora, PaginaNaTela } from '../../../../compartilhado/api'
import { temProgresso } from '../../../../compartilhado/progresso'
import type { EstadoDaPagina } from '../../usePagina'
import { ListaConquistas } from '../ListaConquistas'
import { Progresso } from '../Progresso'
import { Vazio } from '../Vazio'
import { Analises, porcento, Recomendam } from './Analises'
import { ConquistasDaSteam } from './ConquistasDaSteam'
import { Midia } from './Midia'
import { Mods } from './Mods'
import { OndeComprar, ResumoDosPrecos } from './OndeComprar'
import { localidade, t } from '../../../../compartilhado/idioma'

const ABAS = [
  { id: 'geral', nome: t('Visão geral') },
  { id: 'analises', nome: t('Análises') },
  { id: 'comprar', nome: t('Onde comprar') },
  { id: 'conquistas', nome: t('Conquistas') },
  { id: 'midia', nome: t('Mídia') },
  { id: 'mods', nome: 'Mods' }
] as const
export type AbaDoJogo = (typeof ABAS)[number]['id']

interface Props {
  /** `null` para um jogo fora da biblioteca. */
  jogo: JogoNaTela | null
  estado: EstadoDaPagina
  aba: AbaDoJogo
  aoMudarAba: (aba: AbaDoJogo) => void
  aoFalhar: (erro: string) => void
}

/** Tudo o que fica embaixo do destaque, igual no computador e no celular. */
export function AbasDoJogo({ jogo, estado, aba, aoMudarAba, aoFalhar }: Props) {
  const { pagina, erro, tentar } = estado
  const conquistas = jogo?.conquistas
  const abas = ABAS.filter(({ id }) => {
    if (id === 'conquistas') return conquistas != null
    // Sem página na Steam, não há de onde tirar análises, preços e imagens.
    return pagina !== null || id === 'geral' || id === 'mods'
  })
  const aberta = abas.some((a) => a.id === aba) ? aba : 'geral'
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    // No celular, as abas passam da largura da tela.
    nav.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [aberta])
  const abrirFora = async (lugar: LugarFora) => {
    const resultado = await window.kymera.pagina.abrirFora(lugar)
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  const comum = { abrirFora: (lugar: LugarFora) => void abrirFora(lugar), aoFalhar }
  /** O que falta para mostrar as partes que vêm da loja. */
  const semPagina = pagina ? null : erro ? (
    <div className="nota" role="alert">
      <p>{erro}</p>
      <button type="button" className="secundario mostrar" onClick={tentar}>
        {t('Tentar de novo')}
      </button>
    </div>
  ) : pagina === undefined ? (
    <p className="nota" role="status">
      {t('Buscando na loja da Steam…')}
    </p>
  ) : (
    <Vazio
      icone={Store}
      titulo={t('Este jogo não está na loja da Steam')}
      texto={t('O Kymera procura pelo nome. Se ele estiver escrito de outro jeito, troque o nome do jogo e abra de novo.')}
    />
  )
  return (
    <>
      <nav ref={nav} className="abas abas-do-jogo" aria-label={t('Partes da página')}>
        {abas.map(({ id, nome }) => (
          <button key={id} type="button" aria-current={aberta === id ? 'page' : undefined} onClick={() => aoMudarAba(id)}>
            {nome}
          </button>
        ))}
      </nav>
      <div className="conteudo-da-aba" key={aberta}>
        {aberta === 'conquistas' && jogo && conquistas ? (
          <>
            <section className="secao">
              <header>
                <h2>{t('Conquistas')}</h2>
                <Progresso {...conquistas} />
                <span>{Math.floor((conquistas.feitas / conquistas.total) * 100)}%</span>
              </header>
              <ListaConquistas jogo={jogo} />
            </section>
            {temProgresso(jogo.origem) && <ConquistasDaSteam jogo={jogo} />}
          </>
        ) : aberta === 'mods' ? (
          <Mods jogo={jogo} pagina={pagina ?? null} {...comum} />
        ) : !pagina ? (
          semPagina
        ) : aberta === 'analises' ? (
          <Analises pagina={pagina} jogo={jogo} aoFalhar={aoFalhar} />
        ) : aberta === 'comprar' ? (
          <OndeComprar estado={{ ...estado, pagina }} abrirFora={comum.abrirFora} />
        ) : aberta === 'midia' ? (
          <Midia pagina={pagina} />
        ) : (
          <VisaoGeral estado={{ ...estado, pagina }} abrirFora={comum.abrirFora} aoMudarAba={aoMudarAba} />
        )}
      </div>
    </>
  )
}

interface PropsDaVisao {
  estado: EstadoDaPagina & { pagina: PaginaNaTela }
  abrirFora: (lugar: LugarFora) => void
  aoMudarAba: (aba: AbaDoJogo) => void
}

function VisaoGeral({ estado, abrirFora, aoMudarAba }: PropsDaVisao) {
  const { pagina } = estado
  const { appId, sobre, generos, notaDaSteam } = pagina
  const [doKymera, setDoKymera] = useState<Pick<AnalisesNaTela, 'total' | 'recomendam'> | null>(null)
  useEffect(() => {
    let atual = true
    void window.kymera.pagina
      .analises(appId, { ordem: 'uteis', recomenda: null }, 0)
      .then((r) => atual && r.ok && setDoKymera(r))
    return () => {
      atual = false
    }
  }, [appId])
  const ficha = [
    [t('Desenvolvedora'), sobre?.desenvolvedora],
    [t('Publicadora'), sobre?.publicadora],
    [t('Lançamento'), sobre?.lancadoEm && new Date(sobre.lancadoEm).toLocaleDateString(localidade(), { dateStyle: 'medium' })]
  ].filter(([, valor]) => valor)
  return (
    <div className="visao-geral">
      <div>
        <section className="quadro-do-jogo sobre-o-jogo">
          <h2>{t('Sobre o jogo')}</h2>
          <p>{sobre?.descricao ?? t('A loja da Steam não tem uma descrição deste jogo.')}</p>
          {generos.length > 0 && (
            <ul className="generos" aria-label={t('Gêneros')}>
              {generos.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          )}
          <dl>
            {ficha.map(([nome, valor]) => (
              <div key={nome}>
                <dt>{nome}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="quadro-do-jogo">
          <header>
            <h2>{t('Análises da comunidade')}</h2>
            <button type="button" className="mais" aria-label={t('Ver as análises')} onClick={() => aoMudarAba('analises')}>
              {t('Ver todas')}
              <ArrowRight aria-hidden size={18} />
            </button>
          </header>
          {doKymera && doKymera.total > 0 && (
            <div>
              <h3>{t('No Kymera')}</h3>
              <Recomendam porcento={porcento(doKymera)} quantas={doKymera.total} />
            </div>
          )}
          {notaDaSteam && (
            <div>
              <h3>{t('Na Steam')}</h3>
              <Recomendam porcento={notaDaSteam.positivas} quantas={notaDaSteam.total} />
            </div>
          )}
          {doKymera?.total === 0 && <p className="nota">{t('Ninguém escreveu no Kymera ainda.')}</p>}
          {!notaDaSteam && <p className="nota">{t('A Steam ainda não tem uma nota para este jogo.')}</p>}
        </section>
      </div>
      <ResumoDosPrecos
        estado={estado}
        abrirFora={abrirFora}
        verMais={
          <button type="button" className="mais" onClick={() => aoMudarAba('comprar')}>
            {t('Ver ofertas')}
            <ArrowRight aria-hidden size={18} />
          </button>
        }
      />
    </div>
  )
}
