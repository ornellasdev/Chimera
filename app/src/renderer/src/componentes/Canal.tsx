import { Bell, BellOff, Pin, Search, Users, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import type { CanalNaTela, MembroNaTela, MensagemNaTela, ServidorNaTela } from '../../../compartilhado/api'
import { corDoNome, formatarDia, formatarHora } from '../mensagens'
import { Miniaturas } from './Anexos'
import { Foto } from './ListaAmigos'
import { BotaoConvidar, MembrosDoServidor } from './Servidores'
import { NomeDaPessoa } from './Verificado'
import { t } from '../../../compartilhado/idioma'

/** O que a coluna ao lado das mensagens mostra. */
export type Lateral = 'membros' | 'fixadas' | 'busca'

interface PropsBotoes {
  canal: CanalNaTela
  lateral: Lateral | null
  aoMudar: (lateral: Lateral | null) => void
  aoFalhar: (erro: string) => void
}

const ICONES = { fixadas: Pin, busca: Search, membros: Users }
const NOMES = { fixadas: t('Mensagens fixadas'), busca: t('Buscar mensagens'), membros: t('Membros') }

/** Deixa de contar as mensagens novas do canal, ou volta a contar. */
export async function silenciarCanal(canal: CanalNaTela, aoFalhar: (erro: string) => void) {
  const resultado = await window.kymera.servidores.silenciarCanal(canal.id, !canal.silenciado)
  if (!resultado.ok) aoFalhar(resultado.erro)
}

/** Os botões do alto de um canal de texto. */
export function BotoesDoCanal({ canal, lateral, aoMudar, aoFalhar }: PropsBotoes) {
  const abrir = (qual: Lateral) => {
    const Icone = ICONES[qual]
    return (
      <button
        type="button"
        className="icone"
        aria-label={NOMES[qual]}
        title={NOMES[qual]}
        aria-pressed={lateral === qual}
        onClick={() => aoMudar(lateral === qual ? null : qual)}
      >
        <Icone aria-hidden size={22} />
      </button>
    )
  }
  const Sino = canal.silenciado ? BellOff : Bell
  return (
    <div className="botoes-do-canal">
      {abrir('fixadas')}
      <button
        type="button"
        className="icone"
        aria-label={t('Silenciar canal')}
        title={canal.silenciado ? t('Voltar a avisar das mensagens novas') : t('Silenciar o canal, só para você')}
        aria-pressed={canal.silenciado === true}
        onClick={() => void silenciarCanal(canal, aoFalhar)}
      >
        <Sino aria-hidden size={22} />
      </button>
      {abrir('busca')}
      {abrir('membros')}
    </div>
  )
}

interface PropsLateral {
  servidor: ServidorNaTela
  canal: CanalNaTela
  qual: Lateral
  membros: { membros: MembroNaTela[] | null; erro: string | null }
  /** Leva a uma mensagem da lista. */
  aoIr: (mensagem: number) => void
  aoFechar: () => void
  aoFalhar: (erro: string) => void
}

/** Os membros, as mensagens fixadas ou a busca, ao lado das mensagens. */
export function LateralDoCanal({ servidor, canal, qual, membros, aoIr, aoFechar, aoFalhar }: PropsLateral) {
  return (
    <aside className="lateral-do-canal" aria-label={NOMES[qual]}>
      <header>
        <h2>{NOMES[qual]}</h2>
        {qual === 'membros' ? (
          <BotaoConvidar servidor={servidor} />
        ) : (
          // O gesto de voltar do celular fecha por este botão.
          <button type="button" className="icone" data-volta aria-label={t('Fechar')} title={t('Fechar')} onClick={aoFechar}>
            <X aria-hidden size={22} />
          </button>
        )}
      </header>
      {qual === 'membros' && <MembrosDoServidor servidor={servidor} {...membros} aoFalhar={aoFalhar} />}
      {qual === 'fixadas' && <Fixadas canal={canal} cuida={servidor.papel !== 'membro'} aoIr={aoIr} />}
      {qual === 'busca' && <Busca canal={canal} aoIr={aoIr} />}
    </aside>
  )
}

function Fixadas({ canal, cuida, aoIr }: { canal: CanalNaTela; cuida: boolean; aoIr: (mensagem: number) => void }) {
  const [mensagens, setMensagens] = useState<MensagemNaTela[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  useEffect(() => {
    let atual = true
    const buscar = async () => {
      const resultado = await window.kymera.servidores.verFixadas(canal.id)
      if (!atual) return
      setErro(resultado.ok ? null : resultado.erro)
      if (resultado.ok) setMensagens(resultado.mensagens)
    }
    void buscar()
    const cancelar = window.kymera.aoMudarCanal((mudou) => mudou === canal.id && void buscar())
    return () => {
      atual = false
      cancelar()
    }
  }, [canal.id])
  if (erro) return <p role="alert">{erro}</p>
  if (!mensagens) return <p role="status">{t('Buscando as mensagens…')}</p>
  if (mensagens.length === 0) {
    return <p>{cuida ? t('Nenhuma ainda. Para fixar, passe o mouse em uma mensagem, ou toque nela, e use o alfinete.') : t('Nenhuma ainda. Quem cuida do servidor pode fixar as importantes aqui.')}</p>
  }
  return <Achadas mensagens={mensagens} aoIr={aoIr} />
}

function Busca({ canal, aoIr }: { canal: CanalNaTela; aoIr: (mensagem: number) => void }) {
  const [texto, setTexto] = useState('')
  const [achadas, setAchadas] = useState<MensagemNaTela[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [buscando, setBuscando] = useState(false)
  const buscar = async (evento: FormEvent) => {
    evento.preventDefault()
    if (!texto.trim() || buscando) return
    setBuscando(true)
    const resultado = await window.kymera.servidores.buscarNoCanal(canal.id, texto.trim())
    setBuscando(false)
    setErro(resultado.ok ? null : resultado.erro)
    setAchadas(resultado.ok ? resultado.mensagens : null)
  }
  return (
    <>
      <form onSubmit={(e) => void buscar(e)}>
        <label className="busca">
          <Search aria-hidden size={18} />
          <input
            type="search"
            autoFocus
            maxLength={100}
            placeholder={t('Buscar em {nome}', { nome: canal.nome })}
            aria-label={t('Buscar mensagens')}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </label>
      </form>
      {erro && <p role="alert">{erro}</p>}
      <p role="status">{buscando ? t('Buscando…') : achadas?.length === 0 ? t('Nenhuma mensagem com esse texto.') : !achadas && !erro && t('Escreva o que procura e aperte Enter.')}</p>
      {achadas && <Achadas mensagens={achadas} aoIr={aoIr} />}
    </>
  )
}

function Achadas({ mensagens, aoIr }: { mensagens: MensagemNaTela[]; aoIr: (mensagem: number) => void }) {
  return (
    <ul className="achadas">
      {mensagens.map(({ id, autor, em, texto, imagens, gif }) => (
        <li key={id}>
          <button type="button" title={t('Ir para a mensagem')} onClick={() => aoIr(id)}>
            {autor && <Foto key={autor.avatar} pessoa={autor} />}
            <span>
              <span className="autor">
                <strong style={{ color: corDoNome(autor?.id ?? '') }}>{autor && <NomeDaPessoa pessoa={autor} />}</strong>
                <time dateTime={em}>
                  {formatarDia(em)}, {formatarHora(em)}
                </time>
              </span>
              {texto && <span>{texto}</span>}
              <Miniaturas mensagem={{ imagens, gif }} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
