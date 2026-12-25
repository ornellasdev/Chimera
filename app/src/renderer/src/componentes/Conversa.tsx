import { SendHorizontal, Trash2 } from 'lucide-react'
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { LETRAS_POR_MENSAGEM, type MensagemNaTela } from '../../../compartilhado/api'
import { convitesNoTexto } from '../../../compartilhado/convite'
import { formatarDia, formatarHora, receberAntigas, receberNovas, separar, type Historico, type Lugar } from '../mensagens'
import { partidasNoTexto } from '../../../compartilhado/partida'
import { CartaoDoConvite } from './Convites'
import { PartidaDoLink } from './Partidas'
import { Dialogo } from './Dialogo'
import { Foto } from './ListaAmigos'

/** Mensagem que ainda não chegou ao servidor. */
interface Pendente {
  chave: string
  texto: string
  erro: string | null
}

/** Cada convite é uma consulta ao servidor. */
const CONVITES_POR_MENSAGEM = 3

/** O que a pessoa escreveu e não enviou, em cada lugar. */
const rascunhos = new Map<string, string>()

interface Props {
  lugar: Lugar
  novas: number
  aoFalhar: (erro: string) => void
}

/** Mensagens e o campo de escrever. Quem usa troca a `key` ao trocar de lugar. */
export function Conversa({ lugar, novas, aoFalhar }: Props) {
  const [historico, setHistorico] = useState<Historico | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendentes, setPendentes] = useState<Pendente[]>([])
  const [texto, setTexto] = useState(rascunhos.get(lugar.id) ?? '')
  const [subindo, setSubindo] = useState(false)
  const [apagando, setApagando] = useState<MensagemNaTela | null>(null)
  const lista = useRef<HTMLDivElement>(null)
  const pedido = useRef(0)
  /** O lugar é montado de novo a cada desenho, mas leva sempre às mesmas mensagens. */
  const aqui = useRef(lugar)
  aqui.current = lugar

  const carregar = useCallback(async () => {
    const vez = ++pedido.current
    const resultado = await aqui.current.ler()
    // Uma resposta atrasada traria de volta o que já mudou.
    if (vez !== pedido.current) return
    if (!resultado.ok) return setErro(resultado.erro)
    setErro(null)
    setHistorico((antes) => receberNovas(antes, resultado.mensagens))
  }, [])

  useEffect(() => {
    void carregar()
    return aqui.current.ouvir(() => void carregar())
  }, [carregar])

  const ultima = historico?.mensagens.at(-1)?.id
  useEffect(() => {
    if (novas === 0 || ultima === undefined) return
    const marcar = () => {
      if (document.visibilityState === 'visible' && document.hasFocus()) void aqui.current.marcarLida(ultima)
    }
    marcar()
    window.addEventListener('focus', marcar)
    return () => window.removeEventListener('focus', marcar)
  }, [novas, ultima])

  const irAoFim = () => lista.current?.scrollTo({ top: 0 })

  const mandar = async ({ chave, texto }: Pendente) => {
    setPendentes((p) => [...p.filter((x) => x.chave !== chave), { chave, texto, erro: null }])
    irAoFim()
    const resultado = await lugar.enviar(texto, chave)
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
    rascunhos.set(lugar.id, valor)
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
    const resultado = await lugar.ler(primeira.id)
    setSubindo(false)
    if (!resultado.ok) return aoFalhar(resultado.erro)
    setHistorico((h) => h && receberAntigas(h, resultado.mensagens))
  }

  const mensagens = historico?.mensagens ?? []
  return (
    <div className="conversa">
      {/* Virada, a lista já nasce no fim e não pula quando chegam mensagens antigas. */}
      <div className="mensagens" ref={lista} tabIndex={0} role="log" aria-label={lugar.titulo}>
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
            const apagavel = m.minha || lugar.apagaTodas
            // Nos canais, cada bloco começa com a foto e o nome de quem escreveu.
            const autor = m.minha ? undefined : m.autor
            return (
              <Fragment key={m.id}>
                {novoDia && <li className="meio">{formatarDia(m.em)}</li>}
                <li className={`${m.minha ? 'minha' : 'dele'}${novoBloco ? ' bloco' : ''}`} tabIndex={apagavel ? 0 : undefined}>
                  {autor && (novoBloco ? <Foto key={autor.avatar} pessoa={autor} /> : <span className="foto" />)}
                  {apagavel && (
                    <button type="button" className="icone" aria-label="Apagar mensagem" title="Apagar" onClick={() => setApagando(m)}>
                      <Trash2 aria-hidden size={18} />
                    </button>
                  )}
                  <p>
                    <span className="so-leitor">{m.minha ? 'Você' : (autor?.nome ?? lugar.nome)}: </span>
                    {autor && novoBloco && <strong aria-hidden>{autor.nome}</strong>}
                    {m.texto}
                    <time dateTime={m.em}>{formatarHora(m.em)}</time>
                  </p>
                </li>
                {convitesNoTexto(m.texto).slice(0, CONVITES_POR_MENSAGEM).map((codigo) => (
                  <li key={codigo} className={m.minha ? 'minha' : 'dele'}>
                    {autor && <span className="foto" />}
                    <CartaoDoConvite codigo={codigo} aoFalhar={aoFalhar} />
                  </li>
                ))}
                {partidasNoTexto(m.texto).slice(0, CONVITES_POR_MENSAGEM).map((codigo) => (
                  <li key={codigo} className={m.minha ? 'minha' : 'dele'}>
                    {autor && <span className="foto" />}
                    <PartidaDoLink codigo={codigo} aoFalhar={aoFalhar} />
                  </li>
                ))}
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
          aria-label={lugar.campo}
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
          aoConfirmar={() => lugar.apagar(apagando.id)}
          aoFechar={() => setApagando(null)}
        >
          <p>{lugar.aoApagar}</p>
        </Dialogo>
      )}
    </div>
  )
}
