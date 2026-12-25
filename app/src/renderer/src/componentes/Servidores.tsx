import {
  BellOff,
  Bird,
  Cat,
  ChevronDown,
  CalendarDays,
  Crown,
  Dog,
  Ellipsis,
  Fish,
  Flame,
  Gamepad2,
  Ghost,
  Hash,
  Mountain,
  Plus,
  Rabbit,
  Search,
  Skull,
  Smartphone,
  Swords,
  UserPlus,
  Users,
  Volume2,
  Zap,
  type LucideIcon
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import {
  CORES,
  LETRAS_POR_NOME,
  SIMBOLOS,
  type CanalNaTela,
  type CaraDoServidor,
  type Cor,
  type MembroNaTela,
  type Papel,
  type Resultado,
  type ServidorNaTela,
  type Simbolo
} from '../../../compartilhado/api'
import { contar, normalizar } from '../formato'
import { DialogoConvites } from './Convites'
import { Dialogo } from './Dialogo'
import { CapaPequena, descreverAmigo, Foto, Novas } from './ListaAmigos'
import { OpcoesDeProtecao } from './Protecao'
import { NomeDaPessoa, NomeDoServidor } from './Verificado'
import { useProtecao } from '../useProtecao'
import { useVoz } from '../voz/contexto'
import { Menu } from './Menu'
import { PessoasNaSala } from './Voz'
import { t } from '../../../compartilhado/idioma'

const DESENHOS: Record<Simbolo, { nome: string; icone: LucideIcon }> = {
  gato: { nome: t('Gato'), icone: Cat },
  cachorro: { nome: t('Cachorro'), icone: Dog },
  passaro: { nome: t('Pássaro'), icone: Bird },
  peixe: { nome: t('Peixe'), icone: Fish },
  coelho: { nome: t('Coelho'), icone: Rabbit },
  fantasma: { nome: t('Fantasma'), icone: Ghost },
  caveira: { nome: t('Caveira'), icone: Skull },
  montanha: { nome: t('Montanha'), icone: Mountain },
  chama: { nome: t('Chama'), icone: Flame },
  raio: { nome: t('Raio'), icone: Zap },
  espada: { nome: t('Espadas'), icone: Swords },
  controle: { nome: t('Controle'), icone: Gamepad2 }
}
const NOMES_DAS_CORES: Record<Cor, string> = {
  roxo: t('Roxo'),
  laranja: t('Laranja'),
  azul: t('Azul'),
  cinza: t('Cinza'),
  vermelho: t('Vermelho'),
  verde: t('Verde')
}

const acoes = () => window.kymera.servidores

/** Um símbolo que esta versão ainda não conhece vira o controle. */
export function SimboloDoServidor({ servidor }: { servidor: Pick<CaraDoServidor, 'simbolo' | 'cor'> }) {
  const Icone = DESENHOS[servidor.simbolo]?.icone ?? Gamepad2
  return (
    <span className={`simbolo ${servidor.cor}`} aria-hidden>
      <Icone size={24} />
    </span>
  )
}

/** O topo da lista de canais, com o desenho e a cor do servidor. */
export function CapaDoServidor({ servidor, children }: { servidor: ServidorNaTela; children: ReactNode }) {
  const Icone = DESENHOS[servidor.simbolo]?.icone ?? Gamepad2
  return (
    <header className={`capa-do-servidor ${servidor.cor}`}>
      <Icone aria-hidden size={150} strokeWidth={1.2} />
      <h1>
        <NomeDoServidor servidor={servidor} size={22} />
      </h1>
      {children}
    </header>
  )
}

/** Os canais silenciados não contam. */
export const novasDoServidor = ({ canais }: ServidorNaTela) => canais.reduce((soma, c) => soma + (c.silenciado ? 0 : c.novas), 0)

export const canaisDeTexto = ({ canais }: ServidorNaTela) => canais.filter((c) => c.tipo === 'texto')

/** A sala de um canal de voz, como a chamada a guarda. */
export const salaDoCanal = (servidor: ServidorNaTela, canal: CanalNaTela) => ({
  onde: { canal: canal.id },
  nome: canal.nome,
  detalhe: servidor.nome,
  servidor: servidor.id
})

export const SERVIDOR_NOVO: CaraDoServidor = { nome: '', simbolo: 'controle', cor: 'roxo' }

/** O nome, o símbolo e a cor, ao criar ou mudar um servidor. */
export function CamposDoServidor({ cara, aoMudar }: { cara: CaraDoServidor; aoMudar: (cara: CaraDoServidor) => void }) {
  const { nome, simbolo, cor } = cara
  return (
    <>
      <CampoNome nome={nome} aoMudar={(novo) => aoMudar({ ...cara, nome: novo })}>
        {t('Nome do servidor')}
      </CampoNome>
      <fieldset className="escolhas">
        <legend>{t('Símbolo')}</legend>
        {SIMBOLOS.map((s) => (
          <label key={s} title={DESENHOS[s].nome}>
            <input type="radio" name="simbolo" checked={s === simbolo} onChange={() => aoMudar({ ...cara, simbolo: s })} />
            <SimboloDoServidor servidor={{ simbolo: s, cor }} />
            <span className="so-leitor">{DESENHOS[s].nome}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="escolhas">
        <legend>{t('Cor')}</legend>
        {CORES.map((c) => (
          <label key={c} title={NOMES_DAS_CORES[c]}>
            <input type="radio" name="cor" checked={c === cor} onChange={() => aoMudar({ ...cara, cor: c })} />
            <span className={`simbolo ${c}`} aria-hidden />
            <span className="so-leitor">{NOMES_DAS_CORES[c]}</span>
          </label>
        ))}
      </fieldset>
    </>
  )
}

function DialogoMudarServidor({ servidor, aoFechar }: { servidor: ServidorNaTela; aoFechar: () => void }) {
  const [cara, setCara] = useState<CaraDoServidor>({ nome: servidor.nome, simbolo: servidor.simbolo, cor: servidor.cor })
  return (
    <Dialogo titulo={t('Mudar servidor')} confirmar={t('Salvar')} aoConfirmar={() => acoes().mudar(servidor.id, cara)} aoFechar={aoFechar}>
      <CamposDoServidor cara={cara} aoMudar={setCara} />
    </Dialogo>
  )
}

function CampoNome({ nome, aoMudar, children }: { nome: string; aoMudar: (nome: string) => void; children: string }) {
  return (
    <label className="campo">
      {children}
      <input value={nome} maxLength={LETRAS_POR_NOME} required autoFocus onChange={(e) => aoMudar(e.target.value)} />
    </label>
  )
}

interface PropsCanal {
  servidor: ServidorNaTela
  /** Sem ele, o diálogo cria um canal. */
  canal?: CanalNaTela
  tipoNovo?: CanalNaTela['tipo']
  aoCriar?: (id: number) => void
  aoFechar: () => void
}

function DialogoCanal({ servidor, canal, tipoNovo = 'texto', aoCriar, aoFechar }: PropsCanal) {
  const { disponivel } = useVoz()
  const [nome, setNome] = useState(canal?.nome ?? '')
  const [tipo, setTipo] = useState<CanalNaTela['tipo']>(tipoNovo)
  const confirmar = async (): Promise<Resultado> => {
    if (canal) return acoes().renomearCanal(canal.id, nome)
    const resultado = await acoes().criarCanal(servidor.id, tipo, nome)
    if (resultado.ok) aoCriar?.(resultado.id)
    return resultado
  }
  return (
    <Dialogo
      titulo={canal ? t('Renomear canal') : t('Criar canal')}
      confirmar={canal ? t('Salvar') : t('Criar')}
      aoConfirmar={confirmar}
      aoFechar={aoFechar}
    >
      <CampoNome nome={nome} aoMudar={setNome}>
        {t('Nome do canal')}
      </CampoNome>
      {!canal && disponivel && (
        <fieldset className="tipos">
          <legend>{t('Tipo')}</legend>
          <label>
            <input type="radio" name="tipo" checked={tipo === 'texto'} onChange={() => setTipo('texto')} />
            <Hash aria-hidden size={18} />
            {t('Texto')}
          </label>
          <label>
            <input type="radio" name="tipo" checked={tipo === 'voz'} onChange={() => setTipo('voz')} />
            <Volume2 aria-hidden size={18} />
            {t('Voz')}
          </label>
        </fieldset>
      )}
    </Dialogo>
  )
}

/** Tudo o que a pessoa pode fazer com o servidor, conforme o papel dela. */
export function OpcoesDoServidor({ servidor, aoCriarCanal }: { servidor: ServidorNaTela; aoCriarCanal: (id: number) => void }) {
  const [aberto, setAberto] = useState<'convite' | 'canal' | 'mudar' | 'apagar' | 'sair' | null>(null)
  const protecao = useProtecao()
  const fechar = () => setAberto(null)
  const dono = servidor.papel === 'dono'
  return (
    <>
      <Menu nome={t('Opções de {nome}', { nome: servidor.nome })} icone={<ChevronDown aria-hidden size={22} />}>
        {servidor.papel !== 'membro' && (
          <button type="button" onClick={() => setAberto('convite')}>
            {t('Convidar pessoas')}
          </button>
        )}
        {dono && (
          <>
            <button type="button" onClick={() => setAberto('canal')}>
              {t('Criar canal')}
            </button>
            <button type="button" onClick={() => setAberto('mudar')}>
              {t('Mudar nome e símbolo')}
            </button>
            <button type="button" onClick={() => setAberto('apagar')}>
              {t('Apagar servidor')}
            </button>
          </>
        )}
        {!dono && (
          <button type="button" onClick={() => setAberto('sair')}>
            {t('Sair do servidor')}
          </button>
        )}
        {!dono && protecao && (
          <button type="button" onClick={() => protecao.denunciar({ tipo: 'servidor', id: servidor.id, servidor: servidor.nome })}>
            {t('Denunciar servidor')}
          </button>
        )}
      </Menu>
      {aberto === 'convite' && <DialogoConvites servidor={servidor} aoFechar={fechar} />}
      {aberto === 'canal' && <DialogoCanal servidor={servidor} aoCriar={aoCriarCanal} aoFechar={fechar} />}
      {aberto === 'mudar' && <DialogoMudarServidor servidor={servidor} aoFechar={fechar} />}
      {aberto === 'apagar' && (
        <Dialogo
          titulo={t('Apagar {nome}?', { nome: servidor.nome })}
          confirmar={t('Apagar')}
          perigo
          aoConfirmar={() => acoes().apagar(servidor.id)}
          aoFechar={fechar}
        >
          <p>{t('Os canais e todas as mensagens somem para todos, e não dá para desfazer.')}</p>
          <p>{t('Para sair sem apagar, passe o servidor para outra pessoa na lista de membros.')}</p>
        </Dialogo>
      )}
      {aberto === 'sair' && (
        <Dialogo
          titulo={t('Sair de {nome}?', { nome: servidor.nome })}
          confirmar={t('Sair|servidor')}
          perigo
          aoConfirmar={() => acoes().sair(servidor.id)}
          aoFechar={fechar}
        >
          <p>{t('Suas mensagens ficam nos canais. Para voltar, você vai precisar de um convite.')}</p>
        </Dialogo>
      )}
    </>
  )
}

interface PropsDasOpcoes {
  servidor: ServidorNaTela
  canal: CanalNaTela
  /** O que mais dá para fazer no canal, para todos. */
  children?: ReactNode
}

/** Renomear e apagar o canal aberto, para o dono. */
export function OpcoesDoCanal({ servidor, canal, children }: PropsDasOpcoes) {
  const [aberto, setAberto] = useState<'renomear' | 'apagar' | null>(null)
  const fechar = () => setAberto(null)
  const dono = servidor.papel === 'dono'
  if (!dono && !children) return null
  return (
    <>
      <Menu nome={t('Opções de {nome}', { nome: canal.nome })} icone={<Ellipsis aria-hidden size={20} />}>
        {children}
        {dono && (
          <>
            <button type="button" onClick={() => setAberto('renomear')}>
              {t('Renomear canal')}
            </button>
            <button type="button" onClick={() => setAberto('apagar')}>
              {t('Apagar canal')}
            </button>
          </>
        )}
      </Menu>
      {aberto === 'renomear' && <DialogoCanal servidor={servidor} canal={canal} aoFechar={fechar} />}
      {aberto === 'apagar' && (
        <Dialogo
          titulo={t('Apagar o canal {nome}?', { nome: canal.nome })}
          confirmar={t('Apagar')}
          perigo
          aoConfirmar={() => acoes().apagarCanal(canal.id)}
          aoFechar={fechar}
        >
          <p>
            {canal.tipo === 'voz'
              ? t('Quem estiver na sala sai da chamada, e as mensagens dela somem para todos.')
              : t('Todas as mensagens dele somem para todos, e não dá para desfazer.')}
          </p>
        </Dialogo>
      )}
    </>
  )
}

const PAGINAS = {
  eventos: { nome: t('Eventos'), icone: CalendarDays },
  jogos: { nome: t('Jogos em comum'), icone: Gamepad2 },
  membros: { nome: t('Membros'), icone: Users }
}
export type PaginaDoServidor = keyof typeof PAGINAS
/** O id do canal aberto, ou uma das páginas do servidor. */
export type LugarNoServidor = number | PaginaDoServidor

interface PropsCanais {
  servidor: ServidorNaTela
  aberto?: LugarNoServidor
  aoAbrir: (lugar: LugarNoServidor) => void
}

/** As páginas do servidor e os canais, os de texto e depois os de voz, com quem está em cada sala. */
export function CanaisDoServidor({ servidor, paginas, aberto, aoAbrir }: PropsCanais & { paginas: PaginaDoServidor[] }) {
  const { disponivel } = useVoz()
  const comuns = { servidor, aberto, aoAbrir }
  return (
    <>
      <ul className="canais">
        {paginas.map((id) => {
          const { nome, icone: Icone } = PAGINAS[id]
          return (
            <li key={id}>
              <button type="button" aria-current={id === aberto ? 'true' : undefined} onClick={() => aoAbrir(id)}>
                <Icone aria-hidden size={20} />
                <span>{nome}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <GrupoDeCanais {...comuns} tipo="texto" titulo={t('Canais de texto')} />
      {/* As salas só aparecem quando dá para conversar nelas. */}
      {disponivel && <GrupoDeCanais {...comuns} tipo="voz" titulo={t('Canais de voz')} />}
    </>
  )
}

function GrupoDeCanais({ servidor, aberto, aoAbrir, tipo, titulo }: PropsCanais & { tipo: CanalNaTela['tipo']; titulo: string }) {
  const { chamada, estado } = useVoz()
  const [criando, setCriando] = useState(false)
  const canais = servidor.canais.filter((c) => c.tipo === tipo)
  const dono = servidor.papel === 'dono'
  if (canais.length === 0 && !dono) return null
  const Icone = tipo === 'voz' ? Volume2 : Hash
  const criar = tipo === 'voz' ? t('Criar canal de voz') : t('Criar canal de texto')
  return (
    <section className="grupo-de-canais" aria-label={titulo}>
      <header>
        <h2>{titulo}</h2>
        {dono && (
          <button type="button" className="icone" aria-label={criar} title={criar} onClick={() => setCriando(true)}>
            <Plus aria-hidden size={20} />
          </button>
        )}
      </header>
      <ul className="canais">
        {canais.map((canal) => (
          <li key={canal.id}>
            <button
              type="button"
              className={canal.silenciado ? 'silenciado' : undefined}
              aria-current={canal.id === aberto ? 'true' : undefined}
              onClick={() => aoAbrir(canal.id)}
            >
              <Icone aria-hidden size={20} />
              <span>{canal.nome}</span>
              {canal.silenciado ? <BellOff role="img" aria-label={t('Silenciado')} size={16} /> : <Novas quantas={canal.novas} />}
            </button>
            {tipo === 'voz' && (
              <PessoasNaSala
                pessoas={(chamada.estaEm({ canal: canal.id }) && estado.pessoas.length > 0 ? estado.pessoas : canal.pessoas) ?? []}
                aoVer={
                  chamada.estaEm({ canal: canal.id })
                    ? (pessoa) => {
                        chamada.verComo('destaque', pessoa)
                        aoAbrir(canal.id)
                      }
                    : undefined
                }
              />
            )}
          </li>
        ))}
      </ul>
      {criando && <DialogoCanal servidor={servidor} tipoNovo={tipo} aoCriar={aoAbrir} aoFechar={() => setCriando(false)} />}
    </section>
  )
}

const BUSCAR_MEMBROS_MS = 120_000

/** Os membros do servidor, com o que cada um faz agora. */
export function useMembros(servidor: ServidorNaTela | null | undefined): { membros: MembroNaTela[] | null; erro: string | null } {
  const [lido, setLido] = useState<{ de: string; membros: MembroNaTela[] | null; erro: string | null } | null>(null)
  const id = servidor?.id
  useEffect(() => {
    if (!id) return
    let atual = true
    const buscar = async () => {
      if (document.visibilityState !== 'visible') return
      const resultado = await acoes().verMembros(id)
      if (!atual) return
      setLido((antes) =>
        resultado.ok
          ? { de: id, membros: resultado.membros, erro: null }
          : { de: id, membros: antes?.de === id ? antes.membros : null, erro: resultado.erro }
      )
    }
    void buscar()
    const relogio = setInterval(() => void buscar(), BUSCAR_MEMBROS_MS)
    document.addEventListener('visibilitychange', buscar)
    return () => {
      atual = false
      clearInterval(relogio)
      document.removeEventListener('visibilitychange', buscar)
    }
  }, [id, servidor?.vez])
  return lido && lido.de === id ? lido : { membros: null, erro: null }
}

interface PropsMembros {
  servidor: ServidorNaTela
  membros: MembroNaTela[] | null
  erro: string | null
  aoFalhar: (erro: string) => void
}

/** Quem está no servidor, por papel e situação, com o que a pessoa pode fazer com cada um. */
export function MembrosDoServidor({ servidor, membros, erro, aoFalhar }: PropsMembros) {
  const [busca, setBusca] = useState('')
  const [aberto, setAberto] = useState<{ acao: 'remover' | 'passar'; membro: MembroNaTela } | null>(null)

  const mudarPapel = async (membro: MembroNaTela, papel: Papel) => {
    const resultado = await acoes().mudarPapel(servidor.id, membro.id, papel)
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  if (!membros) return <p role={erro ? 'alert' : 'status'}>{erro ?? t('Buscando os membros…')}</p>

  const termo = normalizar(busca.trim())
  const achados = membros.filter((m) => normalizar(m.nome).includes(termo))
  const comuns = achados.filter((m) => m.papel === 'membro')
  // Um servidor do Kymera mais antigo não conta quem está online.
  const semSituacao = membros.every((m) => m.estado === undefined)
  const offline = semSituacao ? [] : comuns.filter((m) => m.estado === 'offline')
  const presentes = comuns.filter((m) => !offline.includes(m))

  const dono = servidor.papel === 'dono'
  const podeRemover = (m: MembroNaTela) => !m.eu && (dono || (servidor.papel === 'moderador' && m.papel === 'membro'))
  const linha = (m: MembroNaTela) => (
    <li key={m.id} className={m.estado}>
      <Foto key={m.avatar} pessoa={m} estado={m.estado} />
      <div>
        <strong title={m.nome}>
          <NomeDaPessoa pessoa={m} />
          {m.eu && t(' (você)')}
          {m.papel === 'dono' && <Crown role="img" aria-label={t('Dono do servidor')} size={16} />}
        </strong>
        {m.estado && (
          <p title={m.jogo?.nome}>
            {m.jogo && (m.jogo.noCelular ? <Smartphone aria-hidden size={16} /> : <Gamepad2 aria-hidden size={16} />)}
            <span>{m.bloqueada ? t('Bloqueado por você') : (m.jogo?.nome ?? descreverAmigo({ estado: m.estado, jogo: null }))}</span>
          </p>
        )}
      </div>
      {m.jogo?.capa && <CapaPequena key={m.jogo.capa} endereco={m.jogo.capa} />}
      {!m.eu && (
        <Menu nome={t('Opções de {nome}', { nome: m.nome })} icone={<Ellipsis aria-hidden size={20} />}>
          <OpcoesDeProtecao pessoa={m} />
          {dono && (
            <>
              <button type="button" onClick={() => void mudarPapel(m, m.papel === 'membro' ? 'moderador' : 'membro')}>
                {m.papel === 'membro' ? t('Tornar moderador') : t('Tirar de moderador')}
              </button>
              <button type="button" onClick={() => setAberto({ acao: 'passar', membro: m })}>
                {t('Passar o servidor')}
              </button>
            </>
          )}
          {podeRemover(m) && (
            <button type="button" onClick={() => setAberto({ acao: 'remover', membro: m })}>
              {t('Remover do servidor')}
            </button>
          )}
        </Menu>
      )}
    </li>
  )
  const grupo = (nome: string, deste: MembroNaTela[]) =>
    deste.length > 0 && (
      <section aria-label={nome}>
        <h3>{nome}</h3>
        <ul>{deste.map(linha)}</ul>
      </section>
    )
  return (
    <div className="lista-amigos membros">
      <label className="busca">
        <Search aria-hidden size={18} />
        <input type="search" placeholder={t('Buscar membros')} aria-label={t('Buscar membros')} value={busca} onChange={(e) => setBusca(e.target.value)} />
      </label>
      {grupo(t('Administração'), achados.filter((m) => m.papel === 'dono'))}
      {grupo(t('Moderação'), achados.filter((m) => m.papel === 'moderador'))}
      {grupo(semSituacao ? t('Membros') : 'Online', presentes)}
      {offline.length > 0 && (
        <details open={termo !== '' || undefined}>
          <summary>
            Offline
            <span className="so-leitor">, {contar(offline.length, t('pessoa'), t('pessoas'))}</span>
            <ChevronDown aria-hidden size={20} />
          </summary>
          <ul>{offline.map(linha)}</ul>
        </details>
      )}
      {achados.length === 0 && <p>{t('Ninguém com esse nome.')}</p>}
      {aberto?.acao === 'remover' && (
        <Dialogo
          titulo={t('Remover {nome}?', { nome: aberto.membro.nome })}
          confirmar={t('Remover')}
          perigo
          aoConfirmar={() => acoes().removerMembro(servidor.id, aberto.membro.id)}
          aoFechar={() => setAberto(null)}
        >
          <p>{t('O convite atual também deixa de valer, para a pessoa não voltar com ele.')}</p>
        </Dialogo>
      )}
      {aberto?.acao === 'passar' && (
        <Dialogo
          titulo={t('Passar o servidor para {nome}?', { nome: aberto.membro.nome })}
          confirmar={t('Passar')}
          perigo
          aoConfirmar={() => acoes().mudarPapel(servidor.id, aberto.membro.id, 'dono')}
          aoFechar={() => setAberto(null)}
        >
          <p>{t('Essa pessoa passa a mandar no servidor, e você vira moderador.')}</p>
        </Dialogo>
      )}
    </div>
  )
}

/** Convidar, para quem pode. */
export function BotaoConvidar({ servidor }: { servidor: ServidorNaTela }) {
  const [aberto, setAberto] = useState(false)
  if (servidor.papel === 'membro') return null
  return (
    <>
      <button type="button" className="icone" aria-label={t('Convidar pessoas')} title={t('Convidar pessoas')} onClick={() => setAberto(true)}>
        <UserPlus aria-hidden size={22} />
      </button>
      {aberto && <DialogoConvites servidor={servidor} aoFechar={() => setAberto(false)} />}
    </>
  )
}
