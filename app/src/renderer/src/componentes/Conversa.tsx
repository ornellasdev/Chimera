import { Crown, Flag, ImagePlus, LoaderCircle, Pin, PinOff, Plus, SendHorizontal, Smile, SmilePlus, Trash2 } from 'lucide-react'
import { Fragment, useCallback, useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { IMAGENS_POR_MENSAGEM } from '../../../compartilhado/anexos'
import { LETRAS_POR_MENSAGEM, type GifNaTela, type MensagemNaTela, type Papel, type Resultado, type SituacaoNaTela } from '../../../compartilhado/api'
import { convitesNoTexto } from '../../../compartilhado/convite'
import { partidasNoTexto } from '../../../compartilhado/partida'
import { guardarImagens, prepararImagem, type ImagemPronta } from '../imagens'
import {
  corDoNome,
  formatarDia,
  formatarHora,
  mudarReacao,
  receberAntigas,
  receberNovas,
  separar,
  type Historico,
  type Lugar
} from '../mensagens'
import { useAnexos } from '../useAnexos'
import { usePessoa } from '../useConta'
import { useProtecao } from '../useProtecao'
import { AnexosDaMensagem, ImagensEscolhidas } from './Anexos'
import { CartaoDoConvite } from './Convites'
import { PartidaDoLink } from './Partidas'
import { Dialogo } from './Dialogo'
import { EscolherEmoji } from './EscolherEmoji'
import { EscolherGif } from './EscolherGif'
import { Foto } from './ListaAmigos'
import { NomeDaPessoa } from './Verificado'
import { Menu } from './Menu'
import { t } from '../../../compartilhado/idioma'

/** Mensagem que ainda não chegou ao servidor. */
interface Pendente {
  chave: string
  texto: string
  imagens: ImagemPronta[]
  gif?: GifNaTela
  erro: string | null
}

/** Cada convite é uma consulta ao servidor. */
const CONVITES_POR_MENSAGEM = 3
/** Até onde voltar no histórico para achar uma mensagem fixada ou buscada: mil mensagens. */
const PAGINAS_ATE_A_MENSAGEM = 20

/** O que a pessoa escreveu e não enviou, em cada lugar. */
const rascunhos = new Map<string, string>()
/** E as imagens que ela escolheu. */
const rascunhosDeImagens = new Map<string, ImagemPronta[]>()

/** Limpa os rascunhos ao sair ou trocar de conta. */
export function limparRascunhos(): void {
  rascunhos.clear()
  rascunhosDeImagens.clear()
}

/** O que se sabe agora de quem escreveu. */
export interface QuemEscreveu {
  estado?: SituacaoNaTela['estado']
  papel?: Papel
}

interface Props {
  lugar: Lugar
  novas: number
  /** Mostra a situação de cada pessoa ao lado da mensagem, e a coroa de quem é dono. */
  quem?: (id: string) => QuemEscreveu | undefined
  /** Leva a esta mensagem. Um objeto novo leva de novo. */
  alvo?: { id: number } | null
  /** Botões ao lado do campo de escrever. */
  acoes?: ReactNode
  aoFalhar: (erro: string) => void
}

/** Mensagens e o campo de escrever. Quem usa troca a `key` ao trocar de lugar. */
export function Conversa({ lugar, novas, quem, alvo, acoes, aoFalhar }: Props) {
  const eu = usePessoa()
  const protecao = useProtecao()
  /** Mensagens de pessoas bloqueadas que a pessoa quis ver mesmo assim. */
  const [reveladas, setReveladas] = useState<ReadonlySet<number>>(new Set())
  const [historico, setHistorico] = useState<Historico | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendentes, setPendentes] = useState<Pendente[]>([])
  const [texto, setTexto] = useState(rascunhos.get(lugar.id) ?? '')
  const anexos = useAnexos()
  const [imagens, setImagens] = useState(rascunhosDeImagens.get(lugar.id) ?? [])
  const [preparando, setPreparando] = useState(false)
  /** Por que uma imagem escolhida não entrou. */
  const [recusa, setRecusa] = useState<string | null>(null)
  /** Há um arquivo em cima da conversa, para soltar. */
  const [soltando, setSoltando] = useState(false)
  const [subindo, setSubindo] = useState(false)
  const [apagando, setApagando] = useState<MensagemNaTela | null>(null)
  /** Mensagem a que a pessoa acabou de ir. */
  const [achada, setAchada] = useState<number | null>(null)
  const lista = useRef<HTMLDivElement>(null)
  const campo = useRef<HTMLTextAreaElement>(null)
  const arquivo = useRef<HTMLInputElement>(null)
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

  const mandar = async (pendente: Pendente) => {
    const { chave, texto, imagens, gif } = pendente
    setPendentes((p) => [...p.filter((x) => x.chave !== chave), { ...pendente, erro: null }])
    irAoFim()
    const guardadas = await guardarImagens(imagens)
    const resultado = guardadas.ok
      ? await lugar.enviar({ texto, ...(imagens.length > 0 && { imagens: guardadas.ids }), ...(gif && { gif }) }, chave)
      : guardadas
    if (!resultado.ok) {
      return setPendentes((p) => p.map((x) => (x.chave === chave ? { ...x, erro: resultado.erro } : x)))
    }
    setPendentes((p) => p.filter((x) => x.chave !== chave))
    setHistorico((h) => {
      if (!h || h.mensagens.some((m) => m.id === resultado.id)) return h
      const anterior = h.mensagens.at(-1)
      const nova = {
        id: resultado.id,
        minha: true,
        texto,
        em: new Date().toISOString(),
        ...(imagens.length > 0 && { imagens: imagens.map((i) => i.tela) }),
        ...(gif && { gif }),
        // Dá para reagir e fixar logo, onde as outras também deixam.
        ...(anterior?.reacoes && { reacoes: [] }),
        ...(anterior?.fixada !== undefined && { fixada: false })
      }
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
    if (preparando || (!limpo && imagens.length === 0)) return
    escrever('')
    escolher([])
    void mandar({ chave: crypto.randomUUID(), texto: limpo, imagens, erro: null })
  }
  const escolher = (novas: ImagemPronta[]) => {
    setImagens(novas)
    setRecusa(null)
    rascunhosDeImagens.set(lugar.id, novas)
  }
  const juntarImagens = async (arquivos: File[]) => {
    if (preparando || arquivos.length === 0) return
    const cabem = IMAGENS_POR_MENSAGEM - imagens.length
    let erro = arquivos.length > cabem ? t('Uma mensagem leva até {maximo} imagens.', { maximo: IMAGENS_POR_MENSAGEM }) : null
    setRecusa(null)
    setPreparando(true)
    const novas: ImagemPronta[] = []
    for (const arquivo of arquivos.slice(0, cabem)) {
      const resultado = await prepararImagem(arquivo)
      if (resultado.ok) novas.push(resultado.imagem)
      else erro = resultado.erro
    }
    setPreparando(false)
    const atuais = rascunhosDeImagens.get(lugar.id) ?? []
    escolher([...atuais, ...novas].slice(0, IMAGENS_POR_MENSAGEM))
    setRecusa(erro)
    campo.current?.focus()
  }
  const aoColar = (evento: ClipboardEvent) => {
    const { files, types } = evento.clipboardData
    // Um trecho copiado de uma página ou planilha leva o texto e uma imagem dele. Vale o texto.
    if (!anexos.imagens || files.length === 0 || types.includes('text/plain')) return
    evento.preventDefault()
    void juntarImagens([...files])
  }
  const temArquivo = (evento: DragEvent) => anexos.imagens && evento.dataTransfer.types.includes('Files')
  const aoArrastar = (evento: DragEvent) => {
    if (!temArquivo(evento)) return
    evento.preventDefault()
    setSoltando(true)
  }
  const aoSoltar = (evento: DragEvent) => {
    if (!temArquivo(evento)) return
    evento.preventDefault()
    setSoltando(false)
    void juntarImagens([...evento.dataTransfer.files])
  }
  const aoTeclar = (evento: KeyboardEvent) => {
    // No teclado do celular, Enter pula a linha, como nos outros aplicativos de conversa.
    if (evento.key !== 'Enter' || evento.shiftKey || evento.nativeEvent.isComposing) return
    if (!window.matchMedia('(pointer: fine)').matches) return
    evento.preventDefault()
    enviar()
  }
  /** O emoji entra onde a pessoa estava escrevendo. */
  const porEmoji = (emoji: string) => {
    const { selectionStart, selectionEnd } = campo.current!
    const novo = texto.slice(0, selectionStart) + emoji + texto.slice(selectionEnd)
    if (novo.length > LETRAS_POR_MENSAGEM) return
    escrever(novo)
    campo.current!.focus()
    requestAnimationFrame(() => campo.current?.setSelectionRange(selectionStart + emoji.length, selectionStart + emoji.length))
  }

  const verAntigas = useCallback(async (antes: number) => {
    const resultado = await aqui.current.ler(antes)
    if (resultado.ok) setHistorico((h) => h && receberAntigas(h, resultado.mensagens))
    return resultado
  }, [])
  const subir = async () => {
    const primeira = historico?.mensagens[0]
    if (!primeira) return
    setSubindo(true)
    const resultado = await verAntigas(primeira.id)
    setSubindo(false)
    if (!resultado.ok) aoFalhar(resultado.erro)
  }

  const primeira = historico?.mensagens[0]?.id
  const tentativas = useRef(0)
  useEffect(() => void (tentativas.current = 0), [alvo])
  useEffect(() => {
    if (!alvo || !historico) return
    const linha = lista.current?.querySelector(`[data-mensagem="${alvo.id}"]`)
    if (linha) {
      linha.scrollIntoView({ block: 'center' })
      setAchada(alvo.id)
      const prazo = setTimeout(() => setAchada(null), 2_000)
      return () => clearTimeout(prazo)
    }
    if (primeira === undefined || primeira < alvo.id || !historico.temAntigas) return aoFalhar(t('Essa mensagem não existe mais.'))
    if (tentativas.current++ >= PAGINAS_ATE_A_MENSAGEM) return aoFalhar(t('Essa mensagem está muito longe. Suba pela conversa para achá-la.'))
    void verAntigas(primeira).then((r) => r.ok || aoFalhar(r.erro))
    // Só interessa o pedido e cada página que chega.
  }, [alvo, primeira, historico === null])

  const fazer = async (acao: Promise<Resultado>) => {
    const resultado = await acao
    if (resultado.ok) return
    aoFalhar(resultado.erro)
    // O que mudou na tela antes da resposta volta ao que o servidor sabe.
    void carregar()
  }
  const reagir = (m: MensagemNaTela, emoji: string) => {
    const por = !m.reacoes?.find((r) => r.emoji === emoji)?.minha
    setHistorico((h) => h && { ...h, mensagens: h.mensagens.map((x) => (x.id === m.id ? { ...x, reacoes: mudarReacao(x.reacoes ?? [], emoji, por, eu.nome) } : x)) })
    void fazer(lugar.reagir(m.id, emoji, por))
  }

  const mensagens = historico?.mensagens ?? []
  const ultimaMinha = mensagens.at(-1)?.minha === true
  return (
    <div
      className="conversa"
      onDragOver={aoArrastar}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setSoltando(false)}
      onDrop={aoSoltar}
    >
      {/* Virada, a lista já nasce no fim e não pula quando chegam mensagens antigas. */}
      <div className="mensagens" ref={lista} tabIndex={0} role="log" aria-label={lugar.titulo}>
        <ol>
          {historico?.temAntigas && (
            <li className="meio">
              <button type="button" className="secundario" disabled={subindo} onClick={() => void subir()}>
                {t('Ver mensagens anteriores')}
              </button>
            </li>
          )}
          {historico && mensagens.length + pendentes.length === 0 && (
            <li className="meio">{t('Nenhuma mensagem ainda. Escreva a primeira.')}</li>
          )}
          {!historico && !erro && (
            <li className="meio" role="status">
              {t('Buscando as mensagens…')}
            </li>
          )}
          {mensagens.map((m, i) => {
            const { novoDia, novoBloco } = separar(mensagens[i - 1], m)
            const autor = m.minha ? { ...eu, ...m.autor } : (m.autor ?? lugar.outro)
            const { estado, papel } = quem?.(autor.id) ?? {}
            if (m.bloqueada && !reveladas.has(m.id)) {
              return (
                <Fragment key={m.id}>
                  {novoDia && (
                    <li className="dia">
                      <span>{formatarDia(m.em)}</span>
                    </li>
                  )}
                  <li data-mensagem={m.id} className="mensagem escondida">
                    <time dateTime={m.em}>{formatarHora(m.em)}</time>
                    <p>
                      {t('Mensagem de uma pessoa bloqueada.')}{' '}
                      <button type="button" onClick={() => setReveladas((r) => new Set(r).add(m.id))}>
                        {t('Mostrar')}
                      </button>
                    </p>
                  </li>
                </Fragment>
              )
            }
            return (
              <Fragment key={m.id}>
                {novoDia && (
                  <li className="dia">
                    <span>{formatarDia(m.em)}</span>
                  </li>
                )}
                <li
                  data-mensagem={m.id}
                  className={`mensagem${novoBloco ? ' bloco' : ''}${m.id === achada ? ' achada' : ''}`}
                  tabIndex={0}
                >
                  {novoBloco ? (
                    <Foto key={autor.avatar} pessoa={autor} estado={estado} />
                  ) : (
                    <time dateTime={m.em}>{formatarHora(m.em)}</time>
                  )}
                  <div>
                    {novoBloco && (
                      <p className="autor">
                        <strong style={{ color: m.minha ? undefined : corDoNome(autor.id) }}>
                          <NomeDaPessoa pessoa={autor} />
                        </strong>
                        {papel === 'dono' && <Crown role="img" aria-label={t('Dono do servidor')} size={16} />}
                        <time dateTime={m.em}>{formatarHora(m.em)}</time>
                      </p>
                    )}
                    {(m.texto || m.fixada) && (
                      <p className="texto">
                        {!novoBloco && <span className="so-leitor">{autor.nome}: </span>}
                        {m.texto}
                        {m.fixada && <Pin role="img" aria-label={t('Fixada')} size={14} />}
                      </p>
                    )}
                    <AnexosDaMensagem mensagem={m} autor={autor.nome} aoRecarregar={() => void carregar()} />
                    {convitesNoTexto(m.texto).slice(0, CONVITES_POR_MENSAGEM).map((codigo) => (
                      <CartaoDoConvite key={codigo} codigo={codigo} aoFalhar={aoFalhar} />
                    ))}
                    {partidasNoTexto(m.texto).slice(0, CONVITES_POR_MENSAGEM).map((codigo) => (
                      <PartidaDoLink key={codigo} codigo={codigo} aoFalhar={aoFalhar} />
                    ))}
                    {m.reacoes && m.reacoes.length > 0 && (
                      <div className="reacoes">
                        {m.reacoes.map((r) => (
                          <button
                            key={r.emoji}
                            type="button"
                            aria-pressed={r.minha}
                            aria-label={`${r.emoji} ${r.quantas}`}
                            title={descreverReacao(r)}
                            onClick={() => reagir(m, r.emoji)}
                          >
                            <span>{r.emoji}</span>
                            {r.quantas}
                          </button>
                        ))}
                        <Menu nome={t('Adicionar reação')} solto classe="mais-reacao" icone={<SmilePlus aria-hidden size={18} />}>
                          <EscolherEmoji aoEscolher={(emoji) => reagir(m, emoji)} />
                        </Menu>
                      </div>
                    )}
                  </div>
                  <div className="acoes-da-mensagem">
                    {m.reacoes && (
                      <Menu nome={t('Reagir')} solto icone={<SmilePlus aria-hidden size={18} />}>
                        <EscolherEmoji aoEscolher={(emoji) => reagir(m, emoji)} />
                      </Menu>
                    )}
                    {lugar.fixar && m.fixada !== undefined && (
                      <button
                        type="button"
                        className="icone"
                        aria-label={m.fixada ? t('Soltar mensagem') : t('Fixar mensagem')}
                        title={m.fixada ? t('Soltar') : t('Fixar')}
                        onClick={() => void fazer(lugar.fixar!(m.id, !m.fixada))}
                      >
                        {m.fixada ? <PinOff aria-hidden size={18} /> : <Pin aria-hidden size={18} />}
                      </button>
                    )}
                    {protecao && !m.minha && (
                      <button
                        type="button"
                        className="icone"
                        aria-label={t('Denunciar mensagem')}
                        title={t('Denunciar')}
                        onClick={() => protecao.denunciar({ tipo: lugar.tipo, id: String(m.id), pessoa: autor })}
                      >
                        <Flag aria-hidden size={18} />
                      </button>
                    )}
                    {(m.minha || lugar.apagaTodas) && (
                      <button type="button" className="icone" aria-label={t('Apagar mensagem')} title={t('Apagar')} onClick={() => setApagando(m)}>
                        <Trash2 aria-hidden size={18} />
                      </button>
                    )}
                  </div>
                </li>
              </Fragment>
            )
          })}
          {pendentes.map((p, i) => (
            <li key={p.chave} className={`mensagem pendente${i === 0 && !ultimaMinha ? ' bloco' : ''}`}>
              {i === 0 && !ultimaMinha ? <Foto pessoa={eu} /> : <span />}
              <div>
                {i === 0 && !ultimaMinha && (
                  <p className="autor">
                    <strong>
                      <NomeDaPessoa pessoa={eu} />
                    </strong>
                  </p>
                )}
                {p.texto && <p className="texto">{p.texto}</p>}
                <AnexosDaMensagem mensagem={{ imagens: p.imagens.map((i) => i.tela), gif: p.gif }} autor={eu.nome} />
                {p.imagens.length > 0 && !p.erro && (
                  <p className="enviando" role="status">
                    <LoaderCircle aria-hidden size={16} className="roda" />
                    {t('Enviando…')}
                  </p>
                )}
                {p.erro && (
                  <div className="falha" role="alert">
                    <span>{p.erro}</span>
                    <button type="button" onClick={() => void mandar(p)}>
                      {t('Tentar de novo')}
                    </button>
                    <button type="button" onClick={() => setPendentes((l) => l.filter((x) => x.chave !== p.chave))}>
                      {t('Descartar')}
                    </button>
                  </div>
                )}
              </div>
            </li>
          ))}
          {erro && (
            <li className="meio falha" role="alert">
              <span>{erro}</span>
              <button type="button" onClick={() => void carregar()}>
                {t('Tentar de novo')}
              </button>
            </li>
          )}
        </ol>
      </div>
      <form onSubmit={enviar}>
        {(imagens.length > 0 || preparando || recusa) && (
          <div className="para-enviar">
            {recusa && <p role="alert">{recusa}</p>}
            {imagens.length > 0 && <ImagensEscolhidas imagens={imagens} aoTirar={(id) => escolher(imagens.filter((i) => i.tela.id !== id))} />}
            {preparando && <LoaderCircle role="status" aria-label={t('Preparando a imagem')} size={24} className="roda" />}
          </div>
        )}
        {anexos.imagens && (
          <>
            <button
              type="button"
              className="icone por-imagem"
              aria-label={t('Colocar imagens')}
              title={t('Colocar imagens')}
              disabled={preparando || imagens.length >= IMAGENS_POR_MENSAGEM}
              onClick={() => arquivo.current?.click()}
            >
              <Plus aria-hidden size={22} />
            </button>
            <input
              ref={arquivo}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                const escolhidos = [...(e.target.files ?? [])]
                // Permite escolher o mesmo arquivo de novo.
                e.target.value = ''
                void juntarImagens(escolhidos)
              }}
            />
          </>
        )}
        <textarea
          ref={campo}
          rows={1}
          value={texto}
          maxLength={LETRAS_POR_MENSAGEM}
          placeholder={lugar.convite}
          aria-label={lugar.campo}
          onChange={(e) => escrever(e.target.value)}
          onKeyDown={aoTeclar}
          onPaste={aoColar}
        />
        {acoes}
        {anexos.gifs && (
          <Menu nome="GIFs" paraCima icone={<span className="selo-gif">GIF</span>}>
            <EscolherGif aoEscolher={(gif) => void mandar({ chave: crypto.randomUUID(), texto: '', imagens: [], gif, erro: null })} />
          </Menu>
        )}
        <Menu nome="Emojis" paraCima icone={<Smile aria-hidden size={24} />}>
          <EscolherEmoji aoEscolher={porEmoji} />
        </Menu>
        {/* Sem tirar o foco do campo, o teclado do celular continua aberto. */}
        <button
          type="submit"
          className="enviar"
          aria-label={t('Enviar')}
          disabled={preparando || (!texto.trim() && imagens.length === 0)}
          onPointerDown={(e) => e.preventDefault()}
        >
          <SendHorizontal aria-hidden size={20} />
        </button>
      </form>
      {soltando && (
        <p className="soltar">
          <ImagePlus aria-hidden size={32} />
          {t('Solte para pôr na mensagem')}
        </p>
      )}
      {apagando && (
        <Dialogo
          titulo={t('Apagar esta mensagem?')}
          confirmar={t('Apagar')}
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

function descreverReacao({ nomes, quantas }: { nomes: string[]; quantas: number }): string {
  const resto = quantas - nomes.length
  return resto > 0 ? t('{nomes} e mais {resto}', { nomes: nomes.join(', '), resto }) : nomes.join(', ')
}
