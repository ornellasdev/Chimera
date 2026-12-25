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

const PRAZOS = [1, 3, 7, 15, 30, 90]
/** Nestes, a denúncia já é de um crime. O servidor confere de novo. */
const SEMPRE_CRIME: DenunciaAdministrada['motivo'][] = ['menor', 'intima', 'crime']
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

const ACOES: Record<DecisaoDaDenuncia, (d: DenunciaAdministrada) => [nome: string, explicacao: string]> = {
  manter: () => ['Manter', 'Nada muda. Quem publicou não fica sabendo da denúncia.'],
  remover: ({ tipo }) =>
    tipo === 'pessoa'
      ? ['Limpar o perfil', 'Apaga a foto enviada e a descrição.']
      : tipo === 'servidor'
        ? ['Apagar o servidor', 'Apaga os canais e todas as mensagens, para todos, sem volta.']
        : ['Remover o conteúdo', 'Apaga só o que foi denunciado, para todos.'],
  suspender: ({ tipo }) => [
    tipo === 'servidor' ? 'Suspender o dono' : 'Remover e suspender a conta',
    'A pessoa fica fora por um tempo e volta sozinha no fim do prazo.'
  ],
  banir: ({ tipo }) => [
    tipo === 'servidor' ? 'Banir o dono' : 'Remover e banir a conta',
    'A pessoa não entra mais com esta conta, sem prazo.'
  ]
}
const DECISOES = Object.keys(ACOES) as DecisaoDaDenuncia[]
const FEITAS: Record<DecisaoDaDenuncia, string> = { manter: 'Mantido', remover: 'Removido', suspender: 'Suspensão', banir: 'Banimento' }

function descreverSituacao({ aberta, contestacao, decisao, dias }: DenunciaAdministrada): string | null {
  if (aberta) return contestacao ? 'Contestada' : null
  return decisao === 'suspender' ? `Suspensão de ${contar(dias ?? 0, 'dia', 'dias')}` : decisao && FEITAS[decisao]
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
          {[quando(criadaEm), mesmoAlvo > 0 && `${contar(mesmoAlvo + 1, 'denúncia', 'denúncias')} da mesma coisa`, situacao].filter(Boolean).join(' · ')}
        </p>
      </div>
      <button type="button" className="secundario" aria-label={`Analisar a denúncia sobre ${pessoa.nome}`} onClick={() => setAberto(true)}>
        {denuncia.aberta ? 'Analisar' : 'Ver'}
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
    if (!decisao) return { ok: false, erro: 'Escolha o que fazer.' }
    if (decisao === 'banir' && crime && !laudo.trim()) return { ok: false, erro: 'Diga qual é o laudo da investigação. Até ele sair, dá para suspender a conta.' }
    if (!explicacao.trim()) return { ok: false, erro: 'Escreva o motivo da decisão.' }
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
      confirmar={opcoes.length > 0 ? 'Decidir' : null}
      perigo={decisao !== null && decisao !== 'manter'}
      aoConfirmar={decidir}
      aoFechar={aoFechar}
    >
      <div className="denuncia">
        <section aria-label="O que foi denunciado">
          <p className="autor-denunciado">
            <Foto key={d.acusada?.avatar} pessoa={d.acusada ?? { id: '', nome: copia.nome, avatar: null }} />
            <span>
              <strong>{d.acusada ? <NomeDaPessoa pessoa={d.acusada} /> : `${copia.nome} (conta apagada)`}</strong>
              <small>
                {[
                  copia.servidor && (d.tipo === 'servidor' ? `Dono de ${copia.servidor}` : `Em ${copia.servidor}, #${copia.canal}`),
                  copia.jogo && `Jogo ${copia.jogo} da Steam, ${copia.recomenda ? 'recomenda' : 'não recomenda'}`,
                  copia.em && quando(copia.em),
                  d.acusada?.suspensa && 'Conta suspensa agora'
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </span>
          </p>
          {copia.nome !== d.acusada?.nome && d.acusada && <p>No dia da denúncia, o nome era {copia.nome}.</p>}
          {copia.texto && <blockquote>{copia.texto}</blockquote>}
          <Imagens denuncia={d} inteira={inteira} />
          {erro && (
            <p className="erro" role="alert">
              {erro}
            </p>
          )}
        </section>
        <section aria-label="Quem denunciou">
          <p>
            <strong>Denunciado por {d.de?.nome ?? 'uma conta apagada'}</strong>
          </p>
          {d.texto && <blockquote>{d.texto}</blockquote>}
          <p className="dica">
            {[
              d.mesmoAlvo > 0 && `Há mais ${contar(d.mesmoAlvo, 'denúncia', 'denúncias')} da mesma coisa.`,
              d.jaPunida > 0 && `Esta conta já teve algo removido ${contar(d.jaPunida, 'vez', 'vezes')}.`
            ]
              .filter(Boolean)
              .join(' ')}
          </p>
        </section>
        {d.decisao && (
          <section aria-label="Decisão anterior">
            <p>
              <strong>
                {d.decisao === 'suspender' ? `Suspensão de ${contar(d.dias ?? 0, 'dia', 'dias')}` : FEITAS[d.decisao]} em {quando(d.decididaEm!)}
              </strong>
            </p>
            <blockquote>{d.explicacao}</blockquote>
            {d.laudo && <p>Laudo: {d.laudo}</p>}
          </section>
        )}
        {d.contestacao && (
          <section aria-label="Contestação">
            <p>
              <strong>Contestação de quem {d.contestadaPor === 'autor' ? 'publicou' : 'denunciou'}</strong>
            </p>
            <blockquote>{d.contestacao}</blockquote>
          </section>
        )}
      </div>
      {opcoes.length > 0 && (
        <>
          <fieldset className="motivos decisoes">
            <legend>O que fazer?</legend>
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
              Por quanto tempo
              <select value={dias} onChange={(e) => setDias(Number(e.target.value))}>
                {PRAZOS.map((p) => (
                  <option key={p} value={p}>
                    {contar(p, 'dia', 'dias')}
                  </option>
                ))}
              </select>
            </label>
          )}
          {decisao === 'banir' && (
            <>
              <label className="marcar">
                <input type="checkbox" checked={crime} disabled={obrigatorio} onChange={(e) => setMarcouCrime(e.target.checked)} />
                Este caso envolve um crime
              </label>
              {crime && (
                <label className="campo">
                  Laudo da investigação
                  <input value={laudo} maxLength={LETRAS_NA_DENUNCIA} placeholder="Número, órgão e data" onChange={(e) => setLaudo(e.target.value)} />
                </label>
              )}
              <p className="dica">
                {crime
                  ? 'Só dá para banir por um crime depois do laudo. Até ele sair, suspenda a conta e volte aqui em “Já decididas”.'
                  : 'Sem crime, o mais seguro é suspender por 15 dias, para a pessoa poder contestar, e só depois banir em “Já decididas”.'}
              </p>
            </>
          )}
          {decisao && (
            <label className="campo">
              Motivo da decisão
              <textarea rows={3} maxLength={LETRAS_NA_DENUNCIA} value={explicacao} onChange={(e) => setExplicacao(e.target.value)} />
              <small>
                {decisao === 'manter' ? 'Quem denunciou lê este texto.' : 'Quem denunciou e quem publicou leem este texto. Não diga quem denunciou.'}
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
          Mostrar {contar(imagens.length, 'imagem', 'imagens')}
        </button>
      )}
      {mostrando && (
        <div className="imagens-denunciadas">
          {imagens.map((i) => (
            <img key={i.id} src={i.endereco!} alt="Imagem denunciada" />
          ))}
        </div>
      )}
      {perdidas > 0 && <p className="dica">{perdidas === 1 ? '1 imagem não pôde ser copiada.' : `${perdidas} imagens não puderam ser copiadas.`}</p>}
    </>
  )
}
