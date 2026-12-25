import { Flag, Pencil, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  LETRAS_NA_ANALISE,
  type AnaliseNaTela,
  type AnalisesNaTela,
  type FiltroDasAnalises,
  type JogoNaTela,
  type PaginaNaTela
} from '../../../../compartilhado/api'
import { contar, formatarTempo } from '../../formato'
import { useConta } from '../../useConta'
import { useProtecao } from '../../useProtecao'
import { useGuardado } from '../../useGuardado'
import { Avatar } from '../Avatar'
import { Dialogo } from '../Dialogo'
import { IconeLoja } from '../Loja'
import { ComMiniPerfil } from '../MiniPerfil'
import { NomeDaPessoa } from '../Verificado'
import { localidade, t } from '../../../../compartilhado/idioma'

interface Props {
  pagina: PaginaNaTela
  /** `null` para um jogo fora da biblioteca. */
  jogo: JogoNaTela | null
  aoFalhar: (erro: string) => void
}

type Fonte = 'kymera' | 'steam'
const POR_VEZ = 20

export function Recomendam({ porcento, quantas }: { porcento: number; quantas: number }) {
  return (
    <div className="recomendam">
      <ThumbsUp aria-hidden size={28} />
      <p>
        <strong>{t('{porcento}% recomendam', { porcento })}</strong>
        <span>{contar(quantas, t('análise'), t('análises'))}</span>
      </p>
      <span className="barra-de-notas" aria-hidden>
        <span style={{ width: `${porcento}%` }} />
      </span>
    </div>
  )
}

export const porcento = ({ total, recomendam }: Pick<AnalisesNaTela, 'total' | 'recomendam'>) =>
  Math.round((recomendam / total) * 100)

export function Analises({ pagina: { appId, nome, notaDaSteam }, jogo, aoFalhar }: Props) {
  const administra = useConta()?.administra === true
  const protecao = useProtecao()
  /** As análises de quem a pessoa bloqueia saem da lista. */
  const quantasBloqueadas = protecao?.bloqueadas.length
  /** Nula até a pessoa escolher. Sem ninguém no Kymera, começa pelas da Steam. */
  const [escolhida, setEscolhida] = useState<Fonte | null>(null)
  const [filtro, setFiltro] = useState<FiltroDasAnalises>({ ordem: 'uteis', recomenda: null })
  const [mostrarSpoilers, setMostrarSpoilers] = useGuardado('mostrar-spoilers')
  const [doKymera, setDoKymera] = useState<(AnalisesNaTela & { temMais: boolean }) | null>(null)
  const [daSteam, setDaSteam] = useState<{ analises: AnaliseNaTela[]; proxima: string | null } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [vez, setVez] = useState(0)
  const [dialogo, setDialogo] = useState<'escrever' | { apagar: AnaliseNaTela } | null>(null)
  const [buscandoMais, setBuscandoMais] = useState(false)
  const api = window.kymera.pagina
  /** Para uma resposta demorada não entrar na lista de outro filtro. */
  const filtroAtual = useRef(filtro)
  filtroAtual.current = filtro

  const fonte = escolhida ?? (doKymera?.total === 0 && notaDaSteam ? 'steam' : 'kymera')
  const recarregar = () => setVez((v) => v + 1)

  useEffect(() => {
    let atual = true
    void api.analises(appId, filtro, 0).then((resposta) => {
      if (!atual) return
      if (resposta.ok) {
        setErro(null)
        setDoKymera({ ...resposta, temMais: resposta.analises.length === POR_VEZ })
      } else setErro(resposta.erro)
    })
    return () => {
      atual = false
    }
  }, [appId, filtro, vez, quantasBloqueadas])

  useEffect(() => {
    if (fonte !== 'steam') return
    let atual = true
    setDaSteam(null)
    void api.analisesDaSteam(appId, filtro).then((resposta) => {
      if (!atual) return
      if (resposta.ok) setDaSteam(resposta)
      else {
        setDaSteam({ analises: [], proxima: null })
        aoFalhar(resposta.erro)
      }
    })
    return () => {
      atual = false
    }
  }, [appId, filtro, fonte])

  const verMais = async () => {
    const pedido = filtro
    const mudou = () => filtroAtual.current !== pedido
    setBuscandoMais(true)
    if (fonte === 'steam') {
      const resposta = await api.analisesDaSteam(appId, filtro, daSteam!.proxima!)
      // A Steam pode repetir uma análise se a ordem mudar entre os pedidos.
      if (mudou()) return setBuscandoMais(false)
      if (resposta.ok) setDaSteam((antes) => ({ proxima: resposta.proxima, analises: semRepetir([...(antes?.analises ?? []), ...resposta.analises]) }))
      else aoFalhar(resposta.erro)
    } else {
      const resposta = await api.analises(appId, filtro, doKymera!.analises.length)
      if (mudou()) return setBuscandoMais(false)
      if (resposta.ok) setDoKymera((antes) => ({ ...resposta, temMais: resposta.analises.length === POR_VEZ, analises: semRepetir([...(antes?.analises ?? []), ...resposta.analises]) }))
      else aoFalhar(resposta.erro)
    }
    setBuscandoMais(false)
  }
  const votar = async (analise: AnaliseNaTela) => {
    const util = !analise.util
    const trocar = (sim: boolean) =>
      setDoKymera((antes) => antes && {
        ...antes,
        analises: antes.analises.map((a) => a.id === analise.id ? { ...a, util: sim, uteis: analise.uteis + (sim === analise.util ? 0 : sim ? 1 : -1) } : a)
      })
    trocar(util)
    const resposta = await api.votar(analise.id, util)
    if (resposta.ok) return
    trocar(!util)
    aoFalhar(resposta.erro)
  }

  const minha = doKymera?.minha ?? null
  const lista = fonte === 'steam' ? daSteam?.analises : doKymera?.analises
  const temMais = fonte === 'steam' ? daSteam?.proxima != null : doKymera?.temMais
  const cartao = (a: AnaliseNaTela) => (
    <Analise
      key={a.id}
      analise={a}
      daSteam={fonte === 'steam' && !a.minha}
      ocultarSpoiler={mostrarSpoilers === null && !a.minha}
      aoVotar={() => void votar(a)}
      aoEditar={() => setDialogo('escrever')}
      aoDenunciar={
        protecao && fonte === 'kymera' && !a.minha && a.autor
          ? () => protecao.denunciar({ tipo: 'analise', id: a.id, pessoa: a.autor! })
          : undefined
      }
      aoApagar={a.minha || (administra && fonte === 'kymera') ? () => setDialogo({ apagar: a }) : undefined}
    />
  )
  return (
    <>
      <header className="titulo-da-aba">
        <h2>{t('Análises da comunidade')}</h2>
        {!minha && (
          <button type="button" className="principal" disabled={!doKymera} onClick={() => setDialogo('escrever')}>
            <Pencil aria-hidden size={16} />
            {t('Escrever análise')}
          </button>
        )}
      </header>
      <div className="fontes" role="group" aria-label={t('De onde vêm as análises')}>
        <button type="button" aria-pressed={fonte === 'kymera'} onClick={() => setEscolhida('kymera')}>
          Kymera <span>{doKymera?.total.toLocaleString(localidade())}</span>
        </button>
        <button type="button" aria-pressed={fonte === 'steam'} onClick={() => setEscolhida('steam')}>
          Steam <span>{notaDaSteam?.total.toLocaleString(localidade())}</span>
        </button>
      </div>
      {fonte === 'steam'
        ? notaDaSteam && <Recomendam porcento={notaDaSteam.positivas} quantas={notaDaSteam.total} />
        : doKymera && doKymera.total > 0 && <Recomendam porcento={porcento(doKymera)} quantas={doKymera.total} />}
      <div className="filtros-das-analises">
        <select
          aria-label={t('Quais análises')}
          value={String(filtro.recomenda)}
          onChange={(e) => setFiltro({ ...filtro, recomenda: e.target.value === 'null' ? null : e.target.value === 'true' })}
        >
          <option value="null">{t('Todas as análises')}</option>
          <option value="true">{t('Só quem recomenda')}</option>
          <option value="false">{t('Só quem não recomenda')}</option>
        </select>
        <select
          aria-label={t('Ordem das análises')}
          value={filtro.ordem}
          onChange={(e) => setFiltro({ ...filtro, ordem: e.target.value as FiltroDasAnalises['ordem'] })}
        >
          <option value="uteis">{t('Mais úteis')}</option>
          <option value="novas">{t('Mais recentes')}</option>
        </select>
        <label className="com-chave">
          <input
            type="checkbox"
            role="switch"
            checked={mostrarSpoilers === null}
            onChange={(e) => setMostrarSpoilers(e.target.checked ? null : 'sim')}
          />
          {t('Ocultar spoilers')}
        </label>
      </div>
      {fonte === 'steam' && <p className="nota">{t('Em português, escritas na Steam. A Steam não diz o nome de quem escreveu.')}</p>}
      {fonte === 'kymera' && erro ? (
        <div className="nota" role="alert">
          <p>{erro}</p>
          <button type="button" className="secundario mostrar" onClick={recarregar}>
            {t('Tentar de novo')}
          </button>
        </div>
      ) : (
        <>
          <ul className="analises">
            {minha && fonte === 'kymera' && cartao(minha)}
            {lista?.map(cartao)}
          </ul>
          {!lista ? (
            <p className="nota" role="status">
              {t('Buscando as análises…')}
            </p>
          ) : (
            lista.length === 0 &&
            !(minha && fonte === 'kymera') && (
              <p className="nota">
                {filtro.recomenda !== null
                  ? t('Nenhuma análise com esse filtro.')
                  : fonte === 'steam'
                    ? t('Ninguém escreveu em português na Steam.')
                    : t('Ninguém escreveu sobre {nome} no Kymera ainda. A primeira análise pode ser a sua.', { nome })}
              </p>
            )
          )}
          {temMais && (
            <button type="button" className="secundario mostrar" disabled={buscandoMais} onClick={() => void verMais()}>
              {t('Mostrar mais')}
            </button>
          )}
        </>
      )}
      {dialogo === 'escrever' && (
        <EscreverAnalise
          appId={appId}
          nome={nome}
          atual={minha}
          segundos={jogo && jogo.segundosJogados > 0 ? jogo.segundosJogados : null}
          aoFechar={() => setDialogo(null)}
          aoSalvar={() => {
            setEscolhida('kymera')
            recarregar()
          }}
        />
      )}
      {dialogo && dialogo !== 'escrever' && (
        <Dialogo
          titulo={t('Apagar análise?')}
          confirmar={t('Apagar')}
          perigo
          aoConfirmar={async () => {
            const resposta = await api.apagarAnalise(dialogo.apagar.id)
            if (resposta.ok) recarregar()
            return resposta
          }}
          aoFechar={() => setDialogo(null)}
        >
          <p>
            {dialogo.apagar.minha
              ? t('Sua análise e os votos dela saem do Kymera.')
              : t('A análise de {nome} sai do Kymera para todo mundo.', { nome: dialogo.apagar.autor?.nome ?? t('outra pessoa') })}
          </p>
        </Dialogo>
      )}
    </>
  )
}

const semRepetir = (analises: AnaliseNaTela[]) => [...new Map(analises.map((a) => [a.id, a])).values()]

interface PropsDaAnalise {
  analise: AnaliseNaTela
  daSteam: boolean
  ocultarSpoiler: boolean
  aoVotar: () => void
  aoEditar: () => void
  aoDenunciar?: () => void
  aoApagar?: () => void
}

function Analise({ analise, daSteam, ocultarSpoiler, aoVotar, aoEditar, aoDenunciar, aoApagar }: PropsDaAnalise) {
  const { autor, minha, recomenda, texto, spoiler, segundos, em, uteis, util } = analise
  const [revelada, setRevelada] = useState(false)
  const nome = daSteam ? t('Jogador da Steam') : (autor?.nome ?? t('Conta apagada'))
  const Polegar = recomenda ? ThumbsUp : ThumbsDown
  const votos = uteis === 1 ? t('1 pessoa achou útil') : t('{pessoas} pessoas acharam útil', { pessoas: uteis.toLocaleString(localidade()) })
  return (
    <li>
      <header>
        {daSteam ? <IconeLoja origem="steam" size={36} /> : (
          <ComMiniPerfil pessoa={autor} contorno>
            <Avatar conta={{ nome, avatar: autor?.avatar ?? null }} />
          </ComMiniPerfil>
        )}
        <p>
          <strong>
            <NomeDaPessoa pessoa={{ id: autor?.id ?? '', avatar: autor?.avatar ?? null, nome: minha ? t('{nome} (você)', { nome }) : nome, verificacao: daSteam ? null : autor?.verificacao }} />
          </strong>
          <span>
            {segundos !== null && t('{tempo} de jogo · ', { tempo: formatarTempo(segundos) })}
            {new Date(em).toLocaleDateString(localidade())}
          </span>
        </p>
        <span className={recomenda ? 'veredito' : 'veredito nao'}>
          <Polegar aria-hidden size={20} />
          {recomenda ? t('Recomenda') : t('Não recomenda')}
        </span>
      </header>
      {spoiler && ocultarSpoiler && !revelada ? (
        <button type="button" className="secundario" onClick={() => setRevelada(true)}>
          {t('Contém spoiler. Mostrar')}
        </button>
      ) : (
        <Texto texto={texto} />
      )}
      <footer>
        {daSteam || minha ? (
          <span className="uteis" title={votos}>
            <ThumbsUp aria-hidden size={16} />
            {votos}
          </span>
        ) : (
          <button type="button" className="uteis" aria-pressed={util} title={votos} onClick={aoVotar}>
            <ThumbsUp aria-hidden size={16} />
            {t('Útil')} <span>{uteis.toLocaleString(localidade())}</span>
          </button>
        )}
        {minha && (
          <button type="button" className="icone" aria-label={t('Editar sua análise')} title={t('Editar')} onClick={aoEditar}>
            <Pencil aria-hidden size={16} />
          </button>
        )}
        {aoDenunciar && (
          <button type="button" className="icone" aria-label={t('Denunciar a análise de {nome}', { nome })} title={t('Denunciar')} onClick={aoDenunciar}>
            <Flag aria-hidden size={16} />
          </button>
        )}
        {aoApagar && (
          <button type="button" className="icone" aria-label={t('Apagar a análise de {nome}', { nome })} title={t('Apagar')} onClick={aoApagar}>
            <Trash2 aria-hidden size={16} />
          </button>
        )}
      </footer>
    </li>
  )
}

const TEXTO_LONGO = 600

function Texto({ texto }: { texto: string }) {
  const [inteiro, setInteiro] = useState(false)
  const longo = texto.length > TEXTO_LONGO && !inteiro
  return (
    <div className="texto-da-analise">
      <p>{longo ? `${texto.slice(0, TEXTO_LONGO).trimEnd()}…` : texto}</p>
      {longo && (
        <button type="button" className="mais" onClick={() => setInteiro(true)}>
          {t('Ler tudo')}
        </button>
      )}
    </div>
  )
}

interface PropsDeEscrever {
  appId: string
  nome: string
  atual: AnaliseNaTela | null
  segundos: number | null
  aoSalvar: () => void
  aoFechar: () => void
}

function EscreverAnalise({ appId, nome, atual, segundos, aoSalvar, aoFechar }: PropsDeEscrever) {
  const [recomenda, setRecomenda] = useState<boolean | null>(atual?.recomenda ?? null)
  const [texto, setTexto] = useState(atual?.texto ?? '')
  const [spoiler, setSpoiler] = useState(atual?.spoiler ?? false)
  return (
    <Dialogo
      titulo={t('Sua análise de {nome}', { nome })}
      confirmar={atual ? t('Salvar') : t('Publicar')}
      aoConfirmar={async () => {
        if (recomenda === null) return { ok: false, erro: t('Diga se você recomenda o jogo.') }
        if (!texto.trim()) return { ok: false, erro: t('Escreva a sua análise.') }
        const resposta = await window.kymera.pagina.escreverAnalise(appId, { recomenda, texto: texto.trim(), spoiler, segundos })
        if (resposta.ok) aoSalvar()
        return resposta
      }}
      aoFechar={aoFechar}
    >
      <div className="voto" role="group" aria-label={t('Você recomenda?')}>
        <button type="button" aria-pressed={recomenda === true} onClick={() => setRecomenda(true)}>
          <ThumbsUp aria-hidden size={20} />
          {t('Recomendo')}
        </button>
        <button type="button" className="nao" aria-pressed={recomenda === false} onClick={() => setRecomenda(false)}>
          <ThumbsDown aria-hidden size={20} />
          {t('Não recomendo')}
        </button>
      </div>
      <label className="campo">
        {t('O que você achou?')}
        <textarea rows={6} maxLength={LETRAS_NA_ANALISE} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </label>
      <label className="com-chave">
        <input type="checkbox" role="switch" checked={spoiler} onChange={(e) => setSpoiler(e.target.checked)} />
        {t('Conta algo da história (spoiler)')}
      </label>
      <p className="dica">
        {t('Todos no Kymera podem ler, com o seu nome, a sua foto')}
        {segundos === null ? '.' : t(' e o seu tempo de jogo ({tempo}).', { tempo: formatarTempo(segundos) })}
      </p>
    </Dialogo>
  )
}
