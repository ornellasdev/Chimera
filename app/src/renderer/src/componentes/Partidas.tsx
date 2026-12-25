import { Bell, CalendarDays, CalendarPlus, Gamepad2, LoaderCircle, Minus, Plus, UserCheck, UserPlus, Volume2, X } from 'lucide-react'
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import {
  LETRAS_DA_PARTIDA,
  VAGAS,
  type JogoDaPartida,
  type JogoNaTela,
  type PartidaNaTela,
  type PessoaNaTela,
  type Resultado,
  type ResultadoCom
} from '../../../compartilhado/api'
import { chaveDoJogo, formatarQuando } from '../../../compartilhado/partida'
import { matiz } from '../formato'
import { ContextoDasPartidas, useListaDePartidas, usePartidas, type Rascunho } from '../usePartidas'
import { useMeusServidores } from '../useServidores'
import { BotaoJogar } from './BotaoJogar'
import { Dialogo } from './Dialogo'
import { Foto } from './ListaAmigos'
import { ComMiniPerfil } from './MiniPerfil'
import { Vazio } from './Vazio'
import { localidade, t } from '../../../compartilhado/idioma'

const HORA_MS = 60 * 60_000
/** Depois disso, a partida sai das listas. */
const DURACAO_MS = 6 * HORA_MS
const FOTOS_NO_CARTAO = 5

const acoes = () => window.kymera.partidas

/** O jogo da partida na biblioteca da pessoa, mesmo de outra loja. */
export const acharJogo = (jogos: JogoNaTela[], { nome, appId }: Pick<JogoDaPartida, 'nome' | 'appId'>) =>
  jogos.find((j) => appId !== null && j.id === `steam:${appId}`) ?? jogos.find((j) => chaveDoJogo(j.nome) === chaveDoJogo(nome))

/** Arte larga do jogo. Sem ela, a cor e o nome. */
export function ArteDoJogo({ jogo, children }: { jogo: Pick<JogoDaPartida, 'nome' | 'capa' | 'arte'>; children?: ReactNode }) {
  const [falhas, setFalhas] = useState<string[]>([])
  const imagem = [jogo.arte, jogo.capa].find((i) => i && !falhas.includes(i))
  return (
    <div className="arte-da-partida" style={{ '--matiz': matiz(jogo.nome) } as CSSProperties}>
      {imagem && (
        <img
          key={imagem}
          className={imagem === jogo.arte ? undefined : 'desfocada'}
          src={imagem}
          alt=""
          onError={() => setFalhas([...falhas, imagem])}
        />
      )}
      {children ?? <span>{jogo.nome}</span>}
    </div>
  )
}

/** Uma partida, com o que a pessoa pode fazer com ela. */
export function CartaoDaPartida({ partida, aoFalhar }: { partida: PartidaNaTela; aoFalhar: (erro: string) => void }) {
  const { codigo, nome, quando, vagas, voz, pessoas, vai, minha, dono } = partida
  const { jogos } = usePartidas()
  const [enviando, setEnviando] = useState(false)
  const [cancelando, setCancelando] = useState(false)
  const jogo = acharJogo(jogos, partida.jogo)
  const passou = Date.now() - Date.parse(quando)
  const acabou = passou > DURACAO_MS
  const responder = async (vou: boolean) => {
    setEnviando(true)
    const resultado = await acoes().responder(codigo, vou)
    setEnviando(false)
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  const roda = enviando && <LoaderCircle aria-hidden size={18} className="roda" />
  return (
    <article className="cartao-da-partida" aria-label={t('Partida {nome}', { nome })}>
      <ArteDoJogo jogo={partida.jogo} />
      <div>
        <h3>{nome}</h3>
        <p className="detalhes">
          <span>
            <CalendarDays aria-hidden size={17} />
            <time dateTime={quando}>{formatarQuando(quando)}</time>
          </span>
          {voz && (
            <span>
              <Volume2 aria-hidden size={17} />
              {voz.nome}
            </span>
          )}
          <span>{minha ? t('Criada por você') : t('Criada por {dono}', { dono })}</span>
        </p>
        <div className="quem-vai">
          <p title={pessoas.map((p) => p.nome).join(', ')}>
            <span className="fotos">
              {pessoas.slice(0, FOTOS_NO_CARTAO).map((p) => (
                <Foto key={`${p.id} ${p.avatar}`} pessoa={p} />
              ))}
            </span>
            {t('{quantos}/{vagas} jogadores', { quantos: pessoas.length, vagas })}
            <span className="so-leitor">: {pessoas.map((p) => p.nome).join(', ')}</span>
          </p>
          {acabou ? (
            <span className="dica">{t('Já aconteceu')}</span>
          ) : (
            <div className="acoes">
              {!vai && (
                <button type="button" className="principal" disabled={enviando || pessoas.length >= vagas} onClick={() => void responder(true)}>
                  {roda || <UserPlus aria-hidden size={18} />}
                  {pessoas.length >= vagas ? t('Lotada') : t('Participar')}
                </button>
              )}
              {vai && !minha && (
                <button type="button" className="secundario" disabled={enviando} onClick={() => void responder(false)}>
                  {roda || <UserCheck aria-hidden size={18} />}
                  {t('Desistir')}
                </button>
              )}
              {jogo?.instalado && <BotaoJogar jogo={jogo} aoFalhar={aoFalhar} />}
              {minha && passou < 0 && (
                <button type="button" className="secundario" onClick={() => setCancelando(true)}>
                  {t('Cancelar partida')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      {cancelando && (
        // O envio não pode chegar ao diálogo em que o cartão estiver.
        <div onSubmit={(e) => e.stopPropagation()}>
        <Dialogo
          titulo={t('Cancelar {nome}?', { nome })}
          confirmar={t('Cancelar partida')}
          cancelar={t('Voltar')}
          perigo
          aoConfirmar={() => acoes().cancelar(codigo)}
          aoFechar={() => setCancelando(false)}
        >
          <p>{t('Ela some para todos. Os convites continuam nas conversas e avisam que a partida foi cancelada.')}</p>
        </Dialogo>
        </div>
      )}
    </article>
  )
}

/** A partida de um link, sempre atualizada. */
export function PartidaDoLink({ codigo, aoFalhar }: { codigo: string; aoFalhar: (erro: string) => void }) {
  const [resultado, setResultado] = useState<ResultadoCom<{ partida: PartidaNaTela }> | null>(null)
  useEffect(() => {
    let atual = true
    const buscar = () => void acoes().ver(codigo).then((r) => atual && setResultado(r))
    buscar()
    const cancelar = window.kymera.aoMudarPartida((mudou) => mudou === codigo && buscar())
    return () => {
      atual = false
      cancelar()
    }
  }, [codigo])
  if (!resultado) {
    return (
      <span className="cartao-da-partida esperando" role="status">
        {t('Abrindo a partida…')}
      </span>
    )
  }
  if (!resultado.ok) return <span className="cartao-da-partida esperando">{resultado.erro}</span>
  return <CartaoDaPartida partida={resultado.partida} aoFalhar={aoFalhar} />
}

/** Ao lado do campo de escrever, marca uma partida com quem está na conversa. */
export function BotaoCriarPartida({ rascunho }: { rascunho: Rascunho }) {
  const { criar } = usePartidas()
  return (
    <button type="button" className="icone" aria-label={t('Criar partida')} title={t('Criar partida')} onClick={() => criar(rascunho)}>
      <Gamepad2 aria-hidden size={24} />
    </button>
  )
}

interface PropsLista {
  /** Mostra só as partidas deste servidor. */
  servidor?: string
  /** O que já vem preenchido em uma partida criada daqui. */
  rascunho?: Rascunho
  /** O celular põe o título na própria barra. */
  semTitulo?: boolean
  aoFalhar: (erro: string) => void
}

/** As partidas marcadas, da mais próxima para a mais distante. */
export function ListaDePartidas({ servidor, rascunho, semTitulo, aoFalhar }: PropsLista) {
  const { criar } = usePartidas()
  const todas = useListaDePartidas()
  const partidas = todas?.filter((p) => !servidor || p.servidor === servidor)
  return (
    <div className="lista-de-partidas">
      <header>
        <div>
          {!semTitulo && <h1>{servidor ? t('Eventos') : t('Partidas')}</h1>}
          <p>{servidor ? t('As partidas marcadas neste servidor.') : t('As suas, os convites que você recebeu e as dos seus servidores.')}</p>
        </div>
        <button type="button" className="principal" onClick={() => criar(rascunho)}>
          <CalendarPlus aria-hidden size={18} />
          {t('Criar partida')}
        </button>
      </header>
      {!partidas && <p role="status">{t('Buscando as partidas…')}</p>}
      {partidas?.length === 0 && (
        <Vazio icone={CalendarDays} titulo={t('Nenhuma partida marcada')} texto={t('Escolha um jogo e uma hora, e chame quem vai jogar com você.')} />
      )}
      {partidas && partidas.length > 0 && (
        <ul>
          {partidas.map((p) => (
            <li key={p.codigo}>
              <CartaoDaPartida partida={p} aoFalhar={aoFalhar} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Pessoas escolhidas, com um botão que junta mais uma. */
export function EscolherPessoas({ nome, opcoes, escolhidas, aoMudar }: {
  /** Nome do botão, para o leitor de tela. */
  nome: string
  opcoes: PessoaNaTela[]
  escolhidas: string[]
  aoMudar: (ids: string[]) => void
}) {
  const faltam = opcoes.filter((p) => !escolhidas.includes(p.id))
  return (
    <div className="pessoas-escolhidas">
      {opcoes
        .filter((p) => escolhidas.includes(p.id))
        .map((p) => (
          <span key={p.id} className="pessoa">
            <Foto key={p.avatar} pessoa={p} />
            <ComMiniPerfil pessoa={p}>{p.nome}</ComMiniPerfil>
            <button type="button" className="icone" aria-label={t('Tirar {nome}', { nome: p.nome })} onClick={() => aoMudar(escolhidas.filter((id) => id !== p.id))}>
              <X aria-hidden size={16} />
            </button>
          </span>
        ))}
      {faltam.length > 0 && (
        <label className="mais-pessoas" title={nome}>
          <Plus aria-hidden size={20} />
          {/* Sempre volta para a primeira opção, que não é uma pessoa. */}
          <select aria-label={nome} value="" onChange={(e) => aoMudar([...escolhidas, e.target.value])}>
            <option value="" disabled>
              {nome}
            </option>
            {faltam.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}

const doisDigitos = (n: number) => String(n).padStart(2, '0')
const paraData = (d: Date) => `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`
const paraHora = (d: Date) => `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`

/** A próxima hora cheia ou meia hora, com pelo menos meia hora de folga. */
export function proximoHorario(agora = new Date()): { data: string; hora: string } {
  const meia = HORA_MS / 2
  const quando = new Date(Math.ceil((agora.getTime() + meia) / meia) * meia)
  return { data: paraData(quando), hora: paraHora(quando) }
}

interface PropsCriar {
  rascunho: Rascunho
  amigos: PessoaNaTela[]
  aoCriar: (codigo: string) => void
  aoFechar: () => void
}

function CriarPartida({ rascunho, amigos, aoCriar, aoFechar }: PropsCriar) {
  const { jogos } = usePartidas()
  const { servidores } = useMeusServidores()
  const [jogo, setJogo] = useState(rascunho.jogo ?? '')
  const [nome, setNome] = useState('')
  const [{ data, hora }, setQuando] = useState(proximoHorario)
  const [vagas, setVagas] = useState(4)
  const [canal, setCanal] = useState(rascunho.canal ?? null)
  const [voz, setVoz] = useState<number | null>(null)
  const [convidados, setConvidados] = useState(() => (rascunho.amigos ?? []).filter((id) => amigos.some((a) => a.id === id)))
  const [lembrar, setLembrar] = useState(true)

  const nomes = useMemo(() => [...new Set(jogos.map((j) => j.nome))].sort((a, b) => a.localeCompare(b, localidade())), [jogos])
  const daBiblioteca = jogo.trim() ? acharJogo(jogos, { nome: jogo, appId: null }) : undefined
  const servidor = servidores.find((s) => s.canais.some((c) => c.id === canal))
  const salas = servidor?.canais.filter((c) => c.tipo === 'voz') ?? []

  const criar = async (): Promise<Resultado> => {
    if (canal === null && convidados.length === 0) {
      return { ok: false, erro: t('Escolha onde publicar ou convide pelo menos um amigo.') }
    }
    const quando = new Date(`${data}T${hora}`)
    // Até um minuto antes ainda é “agora”.
    if (!(quando.getTime() > Date.now() - 60_000)) return { ok: false, erro: t('Essa hora já passou.') }
    const resultado = await acoes().criar({
      nome,
      jogo: { nome: daBiblioteca?.nome ?? jogo, appId: daBiblioteca?.origem === 'steam' ? daBiblioteca.id.slice('steam:'.length) : null },
      quando: quando.toISOString(),
      vagas,
      canal,
      voz: salas.some((s) => s.id === voz) ? voz : null,
      lembrar,
      convidados
    })
    if (resultado.ok) aoCriar(resultado.codigo)
    return resultado
  }
  const mudarVagas = (n: number) => setVagas(Math.max(VAGAS.minimo, Math.min(VAGAS.maximo, n)))
  return (
    <Dialogo titulo={t('Criar partida')} confirmar={canal === null ? t('Enviar convite') : t('Publicar convite')} aoConfirmar={criar} aoFechar={aoFechar}>
      <div className="criar-partida">
        <ArteDoJogo jogo={{ nome: jogo.trim() || t('Escolha um jogo'), capa: daBiblioteca?.capa ?? null, arte: daBiblioteca?.arte ?? null }} />
        <label className="campo">
          {t('Jogo')}
          <input
            list="jogos-da-partida"
            value={jogo}
            onChange={(e) => setJogo(e.target.value)}
            placeholder={t('Da sua biblioteca, ou outro')}
            maxLength={120}
            autoComplete="off"
            required
            autoFocus={!rascunho.jogo}
          />
          <datalist id="jogos-da-partida">
            {nomes.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
        <label className="campo">
          {t('Nome da partida')}
          <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={LETRAS_DA_PARTIDA} autoComplete="off" required autoFocus={Boolean(rascunho.jogo)} />
        </label>
        <div className="lado-a-lado">
          <label className="campo">
            {t('Data')}
            <input type="date" value={data} min={paraData(new Date())} onChange={(e) => setQuando({ data: e.target.value, hora })} required />
          </label>
          <label className="campo">
            {t('Horário')}
            <input type="time" value={hora} onChange={(e) => setQuando({ data, hora: e.target.value })} required />
          </label>
          <div className="campo" role="group" aria-label={t('Vagas')}>
            {t('Vagas')}
            <span className="vagas">
              <button type="button" className="icone" aria-label={t('Menos uma vaga')} disabled={vagas <= VAGAS.minimo} onClick={() => mudarVagas(vagas - 1)}>
                <Minus aria-hidden size={18} />
              </button>
              <output>{vagas}</output>
              <button type="button" className="icone" aria-label={t('Mais uma vaga')} disabled={vagas >= VAGAS.maximo} onClick={() => mudarVagas(vagas + 1)}>
                <Plus aria-hidden size={18} />
              </button>
            </span>
          </div>
        </div>
        <div className="lado-a-lado">
          <label className="campo">
            {t('Publicar em')}
            <select value={canal ?? ''} onChange={(e) => setCanal(Number(e.target.value) || null)}>
              <option value="">{t('Só para os convidados')}</option>
              {servidores.map((s) => (
                <optgroup key={s.id} label={s.nome}>
                  {s.canais
                    .filter((c) => c.tipo === 'texto')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        # {c.nome}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="campo">
            {t('Canal de voz')}
            <select value={salas.some((s) => s.id === voz) ? voz! : ''} disabled={salas.length === 0} onChange={(e) => setVoz(Number(e.target.value) || null)}>
              <option value="">{t('Nenhum')}</option>
              {salas.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="campo" role="group" aria-label={t('Convidar amigos')}>
          {t('Convidar amigos')}
          {amigos.length > 0 ? (
            <EscolherPessoas nome={t('Convidar um amigo')} opcoes={amigos} escolhidas={convidados} aoMudar={setConvidados} />
          ) : (
            <p className="dica">{t('Seus amigos aparecem aqui.')}</p>
          )}
        </div>
        <label className="lembrar">
          <Bell aria-hidden size={18} />
          {t('Lembrar 10 minutos antes')}
          <input type="checkbox" className="chave" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} />
        </label>
      </div>
    </Dialogo>
  )
}

interface PropsProvedor {
  jogos: JogoNaTela[]
  amigos: PessoaNaTela[]
  aoFalhar: (erro: string) => void
  children: ReactNode
}

/** Deixa qualquer tela criar uma partida, e abre a de um link ou de um aviso. */
export function ProvedorDePartidas({ jogos, amigos, aoFalhar, children }: PropsProvedor) {
  const [rascunho, setRascunho] = useState<Rascunho | null>(null)
  const [aberta, setAberta] = useState<string | null>(null)
  useEffect(() => {
    const pegar = () => void window.kymera.pegarPartida().then((codigo) => codigo && setAberta(codigo))
    pegar()
    return window.kymera.aoReceberPartida(pegar)
  }, [])
  const valor = useMemo(() => ({ jogos, criar: (novo: Rascunho = {}) => setRascunho(novo) }), [jogos])
  return (
    <ContextoDasPartidas value={valor}>
      {children}
      {rascunho && <CriarPartida rascunho={rascunho} amigos={amigos} aoCriar={setAberta} aoFechar={() => setRascunho(null)} />}
      {aberta && !rascunho && (
        <Dialogo
          titulo={t('Partida')}
          confirmar={t('Fechar')}
          cancelar={null}
          aoConfirmar={async () => ({ ok: true })}
          aoFechar={() => setAberta(null)}
        >
          <PartidaDoLink codigo={aberta} aoFalhar={aoFalhar} />
        </Dialogo>
      )}
    </ContextoDasPartidas>
  )
}
