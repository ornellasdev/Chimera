import { Copy, Link, LoaderCircle, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  HORAS_DOS_LINKS,
  type AmigoNaTela,
  type ConviteNaTela,
  type HorasDoLink,
  type LinkDeConvite,
  type Resultado,
  type ResultadoCom,
  type ServidorNaTela
} from '../../../compartilhado/api'
import { linkDoConvite, separarCodigo } from '../../../compartilhado/convite'
import { contar } from '../formato'
import { useMeusServidores } from '../useServidores'
import { Dialogo } from './Dialogo'
import { SimboloDoServidor } from './Servidores'
import { NomeDoServidor } from './Verificado'

const HORA_MS = 60 * 60_000
const HORAS_DO_AMIGO = 168
const PRAZOS: Record<HorasDoLink, string> = { 1: '1 hora', 24: '1 dia', 168: '7 dias' }

const acoes = () => window.kymera.servidores

/** “Vence em 23 horas”, com a maior unidade que couber. */
export function descreverPrazo(venceEm: string, agora = Date.now()): string {
  const falta = Date.parse(venceEm) - agora
  if (falta <= 0) return 'Vencido'
  const horas = Math.round(falta / HORA_MS)
  if (horas >= 48) return `Vence em ${Math.round(horas / 24)} dias`
  if (horas >= 2) return `Vence em ${horas} horas`
  return `Vence em ${contar(Math.max(1, Math.round(falta / 60_000)), 'minuto', 'minutos')}`
}

/** O servidor do convite, ou por que ele não vale. Nulo enquanto o servidor não responde ou sem um código. */
export function useConvite(codigo: string | null): ResultadoCom<{ convite: ConviteNaTela }> | null {
  const { servidores } = useMeusServidores()
  const [achado, setAchado] = useState<{ codigo: string; resultado: ResultadoCom<{ convite: ConviteNaTela }> } | null>(null)
  useEffect(() => {
    if (!codigo) return
    let atual = true
    void acoes()
      .espiarConvite(codigo)
      .then((resultado) => atual && setAchado({ codigo, resultado }))
    return () => {
      atual = false
    }
    // Entrar em um servidor, ou sair dele, muda o que o convite mostra.
  }, [codigo, servidores.length])
  return achado?.codigo === codigo ? achado.resultado : null
}

/** Como o servidor aparece para quem recebeu o convite. */
export function ResumoDoConvite({ convite }: { convite: ConviteNaTela }) {
  return (
    <div className="resumo-do-convite">
      <SimboloDoServidor servidor={convite} />
      <p>
        <strong>
          <NomeDoServidor servidor={convite} />
        </strong>
        <span>
          {contar(convite.pessoas, 'pessoa', 'pessoas')}
          {convite.dentro ? ' · Você já está nele' : convite.venceEm && ` · ${descreverPrazo(convite.venceEm)}`}
        </span>
      </p>
    </div>
  )
}

/** O convite dentro de uma mensagem, com o botão de entrar. */
export function CartaoDoConvite({ codigo, aoFalhar }: { codigo: string; aoFalhar: (erro: string) => void }) {
  const { abrirServidor } = useMeusServidores()
  const [entrando, setEntrando] = useState(false)
  const resultado = useConvite(codigo)
  if (!resultado) {
    return (
      <span className="cartao-do-convite" role="status">
        Abrindo o convite…
      </span>
    )
  }
  if (!resultado.ok) return <span className="cartao-do-convite">{resultado.erro}</span>
  const { convite } = resultado
  const entrar = async () => {
    if (convite.dentro) return abrirServidor(convite.id)
    setEntrando(true)
    const aceito = await acoes().aceitarConvite(codigo)
    setEntrando(false)
    if (aceito.ok) abrirServidor(aceito.id)
    else aoFalhar(aceito.erro)
  }
  return (
    <div className="cartao-do-convite">
      <ResumoDoConvite convite={convite} />
      <button type="button" className={convite.dentro ? 'secundario' : 'principal'} disabled={entrando} onClick={() => void entrar()}>
        {entrando && <LoaderCircle aria-hidden size={18} className="roda" />}
        {convite.dentro ? 'Abrir servidor' : 'Entrar no servidor'}
      </button>
    </div>
  )
}

/** Cria convites, com ou sem prazo, e mostra os que ainda valem. */
export function DialogoConvites({ servidor, aoFechar }: { servidor: ServidorNaTela; aoFechar: () => void }) {
  /** Nulo enquanto o servidor não responde. */
  const [valendo, setValendo] = useState<{ convite: string | null; links: LinkDeConvite[] } | null>(null)
  /** Zero é sem prazo. */
  const [horas, setHoras] = useState<HorasDoLink | 0>(24)
  const [aviso, setAviso] = useState('')

  const buscar = async () => {
    const resultado = await acoes().verConvite(servidor.id)
    if (resultado.ok) setValendo(resultado)
    else setAviso(resultado.erro)
  }
  useEffect(() => void buscar(), [servidor.id])

  /** O celular pode recusar a cópia. */
  const copiar = (texto: string, copiado: string, recusado = 'Não foi possível copiar. Anote o código.') =>
    window.kymera.copiarTexto(texto).then(
      () => setAviso(copiado),
      () => setAviso(recusado)
    )
  const criar = async (): Promise<Resultado> => {
    const resultado = horas ? await acoes().criarLink(servidor.id, horas) : await acoes().criarConvite(servidor.id)
    if (!resultado.ok) return resultado
    await buscar()
    const codigo = 'codigo' in resultado ? resultado.codigo : resultado.convite
    if (codigo) await copiar(linkDoConvite(codigo), 'Convite criado e link copiado.', 'Convite criado.')
    return resultado
  }
  const cancelar = async (codigo: string, comPrazo: boolean) => {
    const resultado = await (comPrazo ? acoes().cancelarLink(servidor.id, codigo) : acoes().cancelarConvite(servidor.id))
    await buscar()
    setAviso(resultado.ok ? 'Convite cancelado. Ninguém mais entra com ele.' : resultado.erro)
  }

  const linhas = valendo && [
    ...(valendo.convite ? [{ codigo: valendo.convite, detalhe: 'Sem prazo', comPrazo: false }] : []),
    ...valendo.links.map(({ codigo, venceEm, para }) => ({
      codigo,
      detalhe: `${para ? `Só para ${para}. ` : ''}${descreverPrazo(venceEm)}`,
      comPrazo: true
    }))
  ]
  return (
    <Dialogo
      titulo={`Convidar para ${servidor.nome}`}
      confirmar="Criar convite"
      cancelar="Fechar"
      ocupado={!valendo}
      fecharAoConfirmar={false}
      aoConfirmar={criar}
      aoFechar={aoFechar}
    >
      <label className="campo">
        O convite vale por
        <select value={horas} onChange={(e) => setHoras(Number(e.target.value) as HorasDoLink | 0)}>
          {HORAS_DOS_LINKS.map((h) => (
            <option key={h} value={h}>
              {PRAZOS[h]}
            </option>
          ))}
          <option value={0}>Sem prazo, até você cancelar</option>
        </select>
      </label>
      {horas === 0 && valendo?.convite && <p>Só existe um convite sem prazo por vez. O atual deixa de valer.</p>}
      {linhas && linhas.length > 0 && (
        <ul className="convites" aria-label="Convites valendo">
          {linhas.map(({ codigo, detalhe, comPrazo }) => (
            <li key={codigo}>
              <p>
                <output>{separarCodigo(codigo)}</output>
                <span>{detalhe}</span>
              </p>
              <button type="button" className="secundario" onClick={() => void copiar(linkDoConvite(codigo), 'Link copiado.')}>
                <Link aria-hidden size={16} />
                Copiar link
              </button>
              <button
                type="button"
                className="icone"
                aria-label={`Copiar o código ${separarCodigo(codigo)}`}
                title="Copiar só o código"
                onClick={() => void copiar(separarCodigo(codigo), 'Código copiado.')}
              >
                <Copy aria-hidden size={18} />
              </button>
              <button
                type="button"
                className="icone"
                aria-label={`Cancelar o convite ${separarCodigo(codigo)}`}
                title="Cancelar convite"
                onClick={() => void cancelar(codigo, comPrazo)}
              >
                <X aria-hidden size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {linhas?.length === 0 && !aviso && <p>Nenhum convite valendo. Quem estiver com o link ou o código entra no servidor.</p>}
      <p role="status">{aviso}</p>
    </Dialogo>
  )
}

interface PropsConvidar {
  amigo: Pick<AmigoNaTela, 'id' | 'nome'>
  /** Os servidores de que a pessoa é dona. */
  servidores: ServidorNaTela[]
  aoConvidar: () => void
  aoFechar: () => void
}

/** Manda ao amigo, pela conversa, um convite que só serve para ele. */
export function DialogoConvidarAmigo({ amigo, servidores, aoConvidar, aoFechar }: PropsConvidar) {
  const [escolhido, setEscolhido] = useState(servidores[0]?.id)
  const servidor = servidores.find((s) => s.id === escolhido) ?? servidores[0]
  const convidar = async (): Promise<Resultado> => {
    if (!servidor) return { ok: false, erro: 'Esse servidor não existe mais.' }
    const link = await acoes().criarLink(servidor.id, HORAS_DO_AMIGO, amigo.id)
    if (!link.ok) return link
    const texto = `Entre no meu servidor ${servidor.nome}: ${linkDoConvite(link.codigo)}`
    const envio = await window.kymera.enviarMensagem(amigo.id, { texto }, crypto.randomUUID())
    if (envio.ok) aoConvidar()
    return envio
  }
  return (
    <Dialogo titulo={`Convidar ${amigo.nome}`} confirmar="Enviar convite" aoConfirmar={convidar} aoFechar={aoFechar}>
      <fieldset className="lista-de-escolha">
        <legend>Para qual servidor?</legend>
        {servidores.map((s) => (
          <label key={s.id}>
            <input type="radio" name="servidor" checked={s.id === servidor?.id} onChange={() => setEscolhido(s.id)} />
            <SimboloDoServidor servidor={s} />
            <span>{s.nome}</span>
          </label>
        ))}
      </fieldset>
      <p>O convite vai em uma mensagem para {amigo.nome}. Ele vale por 7 dias e não serve para outra pessoa.</p>
    </Dialogo>
  )
}
