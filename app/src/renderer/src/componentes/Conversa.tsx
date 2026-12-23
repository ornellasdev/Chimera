import { SendHorizontal, Trash2 } from 'lucide-react'
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { LETRAS_POR_MENSAGEM, type MensagemNaTela } from '../../../compartilhado/api'
import { formatarDia, formatarHora, receberAntigas, receberNovas, separar, type Historico } from '../mensagens'
import { Dialogo } from './Dialogo'

/** Mensagem que ainda não chegou ao servidor. */
interface Pendente {
  chave: string
  texto: string
  erro: string | null
}

/** O que a pessoa escreveu e não enviou, por amigo. */
const rascunhos = new Map<string, string>()

interface Props {
  amigo: { id: string; nome: string }
  novas: number
  aoFalhar: (erro: string) => void
}

/** Mensagens com um amigo e o campo de escrever. Quem usa troca a `key` ao trocar de amigo. */
export function Conversa({ amigo, novas, aoFalhar }: Props) {
  const [historico, setHistorico] = useState<Historico | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendentes, setPendentes] = useState<Pendente[]>([])
  const [texto, setTexto] = useState(rascunhos.get(amigo.id) ?? '')
  const [subindo, setSubindo] = useState(false)
  const [apagando, setApagando] = useState<MensagemNaTela | null>(null)
  const lista = useRef<HTMLDivElement>(null)
  const pedido = useRef(0)

  const carregar = useCallback(async () => {
    const vez = ++pedido.current
    const resultado = await window.kymera.lerConversa(amigo.id)
    // Uma resposta atrasada traria de volta o que já mudou.
    if (vez !== pedido.current) return
    if (!resultado.ok) return setErro(resultado.erro)
    setErro(null)
    setHistorico((antes) => receberNovas(antes, resultado.mensagens))
  }, [amigo.id])

  useEffect(() => {
    void carregar()
    return window.kymera.aoMudarConversas(() => void carregar())
  }, [carregar])

  const ultima = historico?.mensagens.at(-1)?.id
  useEffect(() => {
    if (novas === 0 || ultima === undefined) return
    const marcar = () => {
      if (document.visibilityState === 'visible' && document.hasFocus()) void window.kymera.marcarLida(amigo.id, ultima)
    }
    marcar()
    window.addEventListener('focus', marcar)
    return () => window.removeEventListener('focus', marcar)
  }, [amigo.id, novas, ultima])

  const irAoFim = () => lista.current?.scrollTo({ top: 0 })

  const mandar = async ({ chave, texto }: Pendente) => {
    setPendentes((p) => [...p.filter((x) => x.chave !== chave), { chave, texto, erro: null }])
    irAoFim()
    const resultado = await window.kymera.enviarMensagem(amigo.id, texto, chave)
    if (!resultado.ok) {
      return setPendentes((p) => p.map((x) => (x.chave === chave ? { ...x, erro: resultado.erro } : x)))
    }
    setPendentes((p) => p.filter((x) => x.chave !== chave))
    setHistorico((h) => {
      if (!h || h.mensagens.some((m) => m.id === resultado.id)) return h
      const nova = { id: resultado.id, minha: true, texto, em: new Date().toISOString() }
      return { ...h, mensagens: [...h.mensagens, nova] }
    })
  }

  const escrever = (valor: string) => {
    setTexto(valor)
    rascunhos.set(amigo.id, valor)
  }
  const enviar = (evento?: FormEvent) => {
    evento?.preventDefault()
    const limpo = texto.trim()
    if (!limpo) return
    escrever('')
    void mandar({ chave: crypto.randomUUID(), texto: limpo, erro: null })
  }
  const aoTeclar = (evento: KeyboardEvent) => {
    // No teclado do celular, Enter pula a linha, como nos outros aplicativos de conversa.
    if (evento.key !== 'Enter' || evento.shiftKey || evento.nativeEvent.isComposing) return
    if (!window.matchMedia('(pointer: fine)').matches) return
    evento.preventDefault()
    enviar()
  }

  const verAntigas = async () => {
    const primeira = historico?.mensagens[0]
    if (!primeira) return
    setSubindo(true)
    const resultado = await window.kymera.lerConversa(amigo.id, primeira.id)
    setSubindo(false)
    if (!resultado.ok) return aoFalhar(resultado.erro)
    setHistorico((h) => h && receberAntigas(h, resultado.mensagens))
  }

  const mensagens = historico?.mensagens ?? []
  return (
    <div className="conversa">
      {/* Virada, a lista já nasce no fim e não pula quando chegam mensagens antigas. */}
      <div className="mensagens" ref={lista} tabIndex={0} role="log" aria-label={`Conversa com ${amigo.nome}`}>
        <ol>
          {historico?.temAntigas && (
            <li className="meio">
              <button type="button" className="secundario" disabled={subindo} onClick={verAntigas}>
                Ver mensagens anteriores
              </button>
            </li>
          )}
          {historico && mensagens.length + pendentes.length === 0 && (
            <li className="meio">Nenhuma mensagem ainda. Escreva a primeira.</li>
          )}
          {!historico && !erro && (
            <li className="meio" role="status">
              Buscando as mensagens…
            </li>
          )}
          {mensagens.map((m, i) => {
            const { novoDia, novoBloco } = separar(mensagens[i - 1], m)
            return (
              <Fragment key={m.id}>
                {novoDia && <li className="meio">{formatarDia(m.em)}</li>}
                <li className={`${m.minha ? 'minha' : 'dele'}${novoBloco ? ' bloco' : ''}`} tabIndex={m.minha ? 0 : undefined}>
                  {m.minha && (
                    <button type="button" className="icone" aria-label="Apagar mensagem" title="Apagar" onClick={() => setApagando(m)}>
                      <Trash2 aria-hidden size={18} />
                    </button>
                  )}
                  <p>
                    <span className="so-leitor">{m.minha ? 'Você' : amigo.nome}: </span>
                    {m.texto}
                    <time dateTime={m.em}>{formatarHora(m.em)}</time>
                  </p>
                </li>
              </Fragment>
            )
          })}
          {pendentes.map((p) => (
            <li key={p.chave} className="minha bloco pendente">
              <p>{p.texto}</p>
              {p.erro && (
                <div className="falha" role="alert">
                  <span>{p.erro}</span>
                  <button type="button" onClick={() => void mandar(p)}>
                    Tentar de novo
                  </button>
                  <button type="button" onClick={() => setPendentes((l) => l.filter((x) => x.chave !== p.chave))}>
                    Descartar
                  </button>
                </div>
              )}
            </li>
          ))}
          {erro && (
            <li className="meio falha" role="alert">
              <span>{erro}</span>
              <button type="button" onClick={() => void carregar()}>
                Tentar de novo
              </button>
            </li>
          )}
        </ol>
      </div>
      <form onSubmit={enviar}>
        <textarea
          rows={1}
          value={texto}
          maxLength={LETRAS_POR_MENSAGEM}
          placeholder="Escreva uma mensagem"
          aria-label={`Mensagem para ${amigo.nome}`}
          onChange={(e) => escrever(e.target.value)}
          onKeyDown={aoTeclar}
        />
        {/* Sem tirar o foco do campo, o teclado do celular continua aberto. */}
        <button
          type="submit"
          className="enviar"
          aria-label="Enviar"
          disabled={!texto.trim()}
          onPointerDown={(e) => e.preventDefault()}
        >
          <SendHorizontal aria-hidden size={22} />
        </button>
      </form>
      {apagando && (
        <Dialogo
          titulo="Apagar esta mensagem?"
          confirmar="Apagar"
          perigo
          aoConfirmar={() => window.kymera.apagarMensagem(apagando.id)}
          aoFechar={() => setApagando(null)}
        >
          <p>Ela some para você e para {amigo.nome}.</p>
        </Dialogo>
      )}
    </div>
  )
}
