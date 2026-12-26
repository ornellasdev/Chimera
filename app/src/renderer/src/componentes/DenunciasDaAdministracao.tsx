import { EyeOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  LETRAS_NA_DENUNCIA,
  type DecisaoDaDenuncia,
  type DenunciaAdministrada,
  type DenunciaInteira,
  type NovaDecisao,
  type Resultado
} from '../../../compartilhado/api'
import { contar } from '../formato'
import { Dialogo } from './Dialogo'
import { Foto } from './ListaAmigos'
import { NOMES_DOS_MOTIVOS, NOMES_DOS_TIPOS } from './Protecao'
import { NomeDaPessoa } from './Verificado'
import { localidade, t } from '../../../compartilhado/idioma'

const PRAZOS = [1, 3, 7, 15, 30, 90]
/** Nestes, a denúncia já é de um crime. O servidor confere de novo. */
const SEMPRE_CRIME: DenunciaAdministrada['motivo'][] = ['menor', 'intima', 'crime']
const quando = (iso: string) => new Date(iso).toLocaleString(localidade(), { dateStyle: 'short', timeStyle: 'short' })

const ACOES: Record<DecisaoDaDenuncia, (d: DenunciaAdministrada) => [nome: string, explicacao: string]> = {
  manter: () => [t('Manter'), t('Nada muda. Quem publicou não fica sabendo da denúncia.')],
  remover: ({ tipo }) =>
    tipo === 'pessoa'
      ? [t('Limpar o perfil'), t('Apaga a foto enviada e a descrição.')]
      : tipo === 'servidor'
        ? [t('Apagar o servidor'), t('Apaga os canais e todas as mensagens, para todos, sem volta.')]
        : [t('Remover o conteúdo'), t('Apaga só o que foi denunciado, para todos.')],
  suspender: ({ tipo }) => [
    tipo === 'servidor' ? t('Suspender o dono') : t('Remover e suspender a conta'),
    t('A pessoa fica fora por um tempo e volta sozinha no fim do prazo.')
  ],
  banir: ({ tipo }) => [
    tipo === 'servidor' ? t('Banir o dono') : t('Remover e banir a conta'),
    t('A pessoa não entra mais com esta conta, sem prazo.')
  ]
}
const DECISOES = Object.keys(ACOES) as DecisaoDaDenuncia[]
const FEITAS: Record<DecisaoDaDenuncia, string> = { manter: t('Mantido'), remover: t('Removido'), suspender: t('Suspensão'), banir: t('Banimento') }

function descreverSituacao({ aberta, contestacao, decisao, dias }: DenunciaAdministrada): string | null {
  if (aberta) return contestacao ? t('Contestada') : null
  return decisao === 'suspender' ? t('Suspensão de {quantos}', { quantos: contar(dias ?? 0, t('dia'), t('dias')) }) : decisao && FEITAS[decisao]
}

export function LinhaDaDenuncia({ denuncia, aoMudar }: { denuncia: DenunciaAdministrada; aoMudar: () => Promise<void> }) {
  const [aberto, setAberto] = useState(false)
  const { copia, acusada, tipo, motivo, criadaEm, mesmoAlvo } = denuncia
  const pessoa = acusada ?? { id: '', nome: copia.nome, avatar: null }
  const situacao = descreverSituacao(denuncia)
  return (
    <li className="denunciada">
      <Foto key={pessoa.avatar} pessoa={pessoa} />
      <div>
        <strong>{NOMES_DOS_MOTIVOS[motivo]}</strong>
        <p>
          {NOMES_DOS_TIPOS[tipo]} · {pessoa.nome}
        </p>
        <p>
          {[quando(criadaEm), mesmoAlvo > 0 && t('{quantos} da mesma coisa', { quantos: contar(mesmoAlvo + 1, t('denúncia'), t('denúncias')) }), situacao].filter(Boolean).join(' · ')}
        </p>
      </div>
      <button type="button" className="secundario" aria-label={t('Analisar a denúncia sobre {nome}', { nome: pessoa.nome })} onClick={() => setAberto(true)}>
        {denuncia.aberta ? t('Analisar') : t('Ver')}
      </button>
      {aberto && <DialogoAnalisar denuncia={denuncia} aoMudar={aoMudar} aoFechar={() => setAberto(false)} />}
    </li>
  )
}

interface PropsDeAnalisar {
  denuncia: DenunciaAdministrada
  aoMudar: () => Promise<void>
  aoFechar: () => void
}

function DialogoAnalisar({ denuncia: d, aoMudar, aoFechar }: PropsDeAnalisar) {
  const [inteira, setInteira] = useState<DenunciaInteira | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [decisao, setDecisao] = useState<DecisaoDaDenuncia | null>(null)
  const [dias, setDias] = useState(7)
  const [marcouCrime, setMarcouCrime] = useState(false)
  const [laudo, setLaudo] = useState('')
  const [explicacao, setExplicacao] = useState('')
  useEffect(() => {
    let atual = true
    void window.kymera.administracao.denuncia(d.id).then((r) => {
      if (!atual) return
      if (r.ok) setInteira(r.denuncia)
      else setErro(r.erro)
    })
    return () => {
      atual = false
    }
  }, [d.id])

  const { copia } = d
  const obrigatorio = SEMPRE_CRIME.includes(d.motivo)
  const crime = obrigatorio || marcouCrime
  // Depois da investigação, a suspensão pode virar banimento.
  const opcoes = d.aberta ? DECISOES.filter((o) => d.acusada || (o !== 'suspender' && o !== 'banir')) : d.decisao === 'suspender' && d.acusada ? (['banir'] as const) : []
  const decidir = async (): Promise<Resultado> => {
    if (!decisao) return { ok: false, erro: t('Escolha o que fazer.') }
    if (decisao === 'banir' && crime && !laudo.trim()) return { ok: false, erro: t('Diga qual é o laudo da investigação. Até ele sair, dá para suspender a conta.') }
    if (!explicacao.trim()) return { ok: false, erro: t('Escreva o motivo da decisão.') }
    const nova: NovaDecisao = {
      decisao,
      explicacao: explicacao.trim(),
      ...(decisao === 'suspender' && { dias }),
      ...(decisao === 'banir' && { crime, laudo: laudo.trim() })
    }
    const r = await window.kymera.administracao.decidir(d.id, nova)
    if (r.ok) await aoMudar()
    return r
  }
  return (
    <Dialogo
      titulo={NOMES_DOS_MOTIVOS[d.motivo]}
      subtitulo={`${NOMES_DOS_TIPOS[d.tipo]} · ${quando(d.criadaEm)}`}
      comX
      confirmar={opcoes.length > 0 ? t('Decidir') : null}
      perigo={decisao !== null && decisao !== 'manter'}
      aoConfirmar={decidir}
      aoFechar={aoFechar}
    >
      <div className="denuncia">
        <section aria-label={t('O que foi denunciado')}>
          <p className="autor-denunciado">
            <Foto key={d.acusada?.avatar} pessoa={d.acusada ?? { id: '', nome: copia.nome, avatar: null }} />
            <span>
              <strong>{d.acusada ? <NomeDaPessoa pessoa={d.acusada} /> : t('{nome} (conta apagada)', { nome: copia.nome })}</strong>
              <small>
                {[
                  copia.servidor && (d.tipo === 'servidor' ? t('Dono de {servidor}', { servidor: copia.servidor }) : t('Em {servidor}, #{canal}', { servidor: copia.servidor, canal: copia.canal })),
                  copia.jogo && t('Jogo {jogo} da Steam, {valor}', { jogo: copia.jogo, valor: copia.recomenda ? t('recomenda') : t('não recomenda') }),
                  copia.em && quando(copia.em),
                  d.acusada?.suspensa && t('Conta suspensa agora')
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </span>
          </p>
          {copia.nome !== d.acusada?.nome && d.acusada && <p>{t('No dia da denúncia, o nome era {nome}.', { nome: copia.nome })}</p>}
          {copia.texto && <blockquote>{copia.texto}</blockquote>}
          <Imagens denuncia={d} inteira={inteira} />
          {erro && (
            <p className="erro" role="alert">
              {erro}
            </p>
          )}
        </section>
        <section aria-label={t('Quem denunciou')}>
          <p>
            <strong>{t('Denunciado por')} {d.de?.nome ?? t('uma conta apagada')}</strong>
          </p>
          {d.texto && <blockquote>{d.texto}</blockquote>}
          <p className="dica">
            {[
              d.mesmoAlvo > 0 && t('Há mais {quantos} da mesma coisa.', { quantos: contar(d.mesmoAlvo, t('denúncia'), t('denúncias')) }),
              d.jaPunida > 0 && t('Esta conta já teve algo removido {quantos}.', { quantos: contar(d.jaPunida, t('vez'), t('vezes')) })
            ]
              .filter(Boolean)
              .join(' ')}
          </p>
        </section>
        {d.decisao && (
          <section aria-label={t('Decisão anterior')}>
            <p>
              <strong>
                {d.decisao === 'suspender' ? t('Suspensão de {quantos}', { quantos: contar(d.dias ?? 0, t('dia'), t('dias')) }) : FEITAS[d.decisao]}{t(' em {quando}', { quando: quando(d.decididaEm!) })}
              </strong>
            </p>
            <blockquote>{d.explicacao}</blockquote>
            {d.laudo && <p>{t('Laudo: {laudo}', { laudo: d.laudo })}</p>}
          </section>
        )}
        {d.contestacao && (
          <section aria-label={t('Contestação')}>
            <p>
              <strong>{d.contestadaPor === 'autor' ? t('Contestação de quem publicou') : t('Contestação de quem denunciou')}</strong>
            </p>
            <blockquote>{d.contestacao}</blockquote>
          </section>
        )}
      </div>
      {opcoes.length > 0 && (
        <>
          <fieldset className="motivos decisoes">
            <legend>{t('O que fazer?')}</legend>
            {opcoes.map((o) => {
              const [nome, detalhe] = ACOES[o](d)
              return (
                <label key={o}>
                  <input type="radio" name="decisao" checked={decisao === o} onChange={() => setDecisao(o)} />
                  <span>
                    {nome}
                    <small>{detalhe}</small>
                  </span>
                </label>
              )
            })}
          </fieldset>
          {decisao === 'suspender' && (
            <label className="campo">
              {t('Por quanto tempo')}
              <select value={dias} onChange={(e) => setDias(Number(e.target.value))}>
                {PRAZOS.map((p) => (
                  <option key={p} value={p}>
                    {contar(p, t('dia'), t('dias'))}
                  </option>
                ))}
              </select>
            </label>
          )}
          {decisao === 'banir' && (
            <>
              <label className="marcar">
                <input type="checkbox" checked={crime} disabled={obrigatorio} onChange={(e) => setMarcouCrime(e.target.checked)} />
                {t('Este caso envolve um crime')}
              </label>
              {crime && (
                <label className="campo">
                  {t('Laudo da investigação')}
                  <input value={laudo} maxLength={LETRAS_NA_DENUNCIA} placeholder={t('Número, órgão e data')} onChange={(e) => setLaudo(e.target.value)} />
                </label>
              )}
              <p className="dica">
                {crime
                  ? t('Só dá para banir por um crime depois do laudo. Até ele sair, suspenda a conta e volte aqui em “Já decididas”.')
                  : t('Sem crime, o mais seguro é suspender por 15 dias, para a pessoa poder contestar, e só depois banir em “Já decididas”.')}
              </p>
            </>
          )}
          {decisao && (
            <label className="campo">
              {t('Motivo da decisão')}
              <textarea rows={3} maxLength={LETRAS_NA_DENUNCIA} value={explicacao} onChange={(e) => setExplicacao(e.target.value)} />
              <small>
                {decisao === 'manter' ? t('Quem denunciou lê este texto.') : t('Quem denunciou e quem publicou leem este texto. Não diga quem denunciou.')}
              </small>
            </label>
          )}
        </>
      )}
    </Dialogo>
  )
}

/** Ninguém vê uma imagem denunciada sem querer. */
function Imagens({ denuncia: { copia }, inteira }: { denuncia: DenunciaAdministrada; inteira: DenunciaInteira | null }) {
  const [mostrando, setMostrando] = useState(false)
  const imagens = [
    ...(inteira?.foto ? [{ id: 'foto', endereco: inteira.foto }] : []),
    ...(copia.gif ? [{ id: 'gif', endereco: copia.gif.endereco }] : []),
    ...(inteira?.imagens.filter((i) => i.endereco) ?? [])
  ]
  const perdidas = inteira ? (copia.imagens ?? 0) - inteira.imagens.filter((i) => i.endereco).length : 0
  return (
    <>
      {imagens.length > 0 && !mostrando && (
        <button type="button" className="secundario" onClick={() => setMostrando(true)}>
          <EyeOff aria-hidden size={18} />
          {t('Mostrar {quantos}', { quantos: contar(imagens.length, t('imagem'), t('imagens')) })}
        </button>
      )}
      {mostrando && (
        <div className="imagens-denunciadas">
          {imagens.map((i) => (
            <img key={i.id} src={i.endereco!} alt={t('Imagem denunciada')} />
          ))}
        </div>
      )}
      {perdidas > 0 && <p className="dica">{perdidas === 1 ? t('1 imagem não pôde ser copiada.') : t('{perdidas} imagens não puderam ser copiadas.', { perdidas })}</p>}
    </>
  )
}
