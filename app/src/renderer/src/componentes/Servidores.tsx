import {
  Bird,
  Cat,
  Dog,
  Ellipsis,
  Fish,
  Flame,
  Gamepad2,
  Ghost,
  Hash,
  Mountain,
  Rabbit,
  Skull,
  Swords,
  Users,
  Volume2,
  Zap,
  type LucideIcon
} from 'lucide-react'
import { useEffect, useState } from 'react'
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
import { DialogoConvites } from './Convites'
import { Dialogo } from './Dialogo'
import { Foto, Novas } from './ListaAmigos'
import { useVoz } from '../voz/contexto'
import { Menu } from './Menu'
import { PessoasNaSala } from './Voz'

const DESENHOS: Record<Simbolo, { nome: string; icone: LucideIcon }> = {
  gato: { nome: 'Gato', icone: Cat },
  cachorro: { nome: 'Cachorro', icone: Dog },
  passaro: { nome: 'Pássaro', icone: Bird },
  peixe: { nome: 'Peixe', icone: Fish },
  coelho: { nome: 'Coelho', icone: Rabbit },
  fantasma: { nome: 'Fantasma', icone: Ghost },
  caveira: { nome: 'Caveira', icone: Skull },
  montanha: { nome: 'Montanha', icone: Mountain },
  chama: { nome: 'Chama', icone: Flame },
  raio: { nome: 'Raio', icone: Zap },
  espada: { nome: 'Espadas', icone: Swords },
  controle: { nome: 'Controle', icone: Gamepad2 }
}
const NOMES_DAS_CORES: Record<Cor, string> = {
  roxo: 'Roxo',
  laranja: 'Laranja',
  azul: 'Azul',
  cinza: 'Cinza',
  vermelho: 'Vermelho',
  verde: 'Verde'
}
const PAPEIS: Record<Papel, string> = { dono: 'Dono', moderador: 'Moderador', membro: 'Membro' }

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

export const novasDoServidor = ({ canais }: ServidorNaTela) => canais.reduce((soma, c) => soma + c.novas, 0)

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
        Nome do servidor
      </CampoNome>
      <fieldset className="escolhas">
        <legend>Símbolo</legend>
        {SIMBOLOS.map((s) => (
          <label key={s} title={DESENHOS[s].nome}>
            <input type="radio" name="simbolo" checked={s === simbolo} onChange={() => aoMudar({ ...cara, simbolo: s })} />
            <SimboloDoServidor servidor={{ simbolo: s, cor }} />
            <span className="so-leitor">{DESENHOS[s].nome}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="escolhas">
        <legend>Cor</legend>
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
    <Dialogo titulo="Mudar servidor" confirmar="Salvar" aoConfirmar={() => acoes().mudar(servidor.id, cara)} aoFechar={aoFechar}>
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
  aoCriar?: (id: number) => void
  aoFechar: () => void
}

function DialogoCanal({ servidor, canal, aoCriar, aoFechar }: PropsCanal) {
  const { disponivel } = useVoz()
  const [nome, setNome] = useState(canal?.nome ?? '')
  const [tipo, setTipo] = useState<CanalNaTela['tipo']>('texto')
  const confirmar = async (): Promise<Resultado> => {
    if (canal) return acoes().renomearCanal(canal.id, nome)
    const resultado = await acoes().criarCanal(servidor.id, tipo, nome)
    if (resultado.ok) aoCriar?.(resultado.id)
    return resultado
  }
  return (
    <Dialogo
      titulo={canal ? 'Renomear canal' : 'Criar canal'}
      confirmar={canal ? 'Salvar' : 'Criar'}
      aoConfirmar={confirmar}
      aoFechar={aoFechar}
    >
      <CampoNome nome={nome} aoMudar={setNome}>
        Nome do canal
      </CampoNome>
      {!canal && disponivel && (
        <fieldset className="tipos">
          <legend>Tipo</legend>
          <label>
            <input type="radio" name="tipo" checked={tipo === 'texto'} onChange={() => setTipo('texto')} />
            <Hash aria-hidden size={18} />
            Texto
          </label>
          <label>
            <input type="radio" name="tipo" checked={tipo === 'voz'} onChange={() => setTipo('voz')} />
            <Volume2 aria-hidden size={18} />
            Voz
          </label>
        </fieldset>
      )}
    </Dialogo>
  )
}

/** Tudo o que a pessoa pode fazer com o servidor, conforme o papel dela. */
export function OpcoesDoServidor({ servidor, aoCriarCanal }: { servidor: ServidorNaTela; aoCriarCanal: (id: number) => void }) {
  const [aberto, setAberto] = useState<'convite' | 'canal' | 'mudar' | 'apagar' | 'sair' | null>(null)
  const fechar = () => setAberto(null)
  const dono = servidor.papel === 'dono'
  return (
    <>
      <Menu nome={`Opções de ${servidor.nome}`} icone={<Ellipsis aria-hidden size={20} />}>
        {servidor.papel !== 'membro' && (
          <button type="button" onClick={() => setAberto('convite')}>
            Convidar pessoas
          </button>
        )}
        {dono && (
          <>
            <button type="button" onClick={() => setAberto('canal')}>
              Criar canal
            </button>
            <button type="button" onClick={() => setAberto('mudar')}>
              Mudar nome e símbolo
            </button>
            <button type="button" onClick={() => setAberto('apagar')}>
              Apagar servidor
            </button>
          </>
        )}
        {!dono && (
          <button type="button" onClick={() => setAberto('sair')}>
            Sair do servidor
          </button>
        )}
      </Menu>
      {aberto === 'convite' && <DialogoConvites servidor={servidor} aoFechar={fechar} />}
      {aberto === 'canal' && <DialogoCanal servidor={servidor} aoCriar={aoCriarCanal} aoFechar={fechar} />}
      {aberto === 'mudar' && <DialogoMudarServidor servidor={servidor} aoFechar={fechar} />}
      {aberto === 'apagar' && (
        <Dialogo
          titulo={`Apagar ${servidor.nome}?`}
          confirmar="Apagar"
          perigo
          aoConfirmar={() => acoes().apagar(servidor.id)}
          aoFechar={fechar}
        >
          <p>Os canais e todas as mensagens somem para todos, e não dá para desfazer.</p>
          <p>Para sair sem apagar, passe o servidor para outra pessoa em Pessoas.</p>
        </Dialogo>
      )}
      {aberto === 'sair' && (
        <Dialogo
          titulo={`Sair de ${servidor.nome}?`}
          confirmar="Sair"
          perigo
          aoConfirmar={() => acoes().sair(servidor.id)}
          aoFechar={fechar}
        >
          <p>Suas mensagens ficam nos canais. Para voltar, você vai precisar de um convite.</p>
        </Dialogo>
      )}
    </>
  )
}

/** Renomear e apagar o canal aberto. Só o dono vê. */
export function OpcoesDoCanal({ servidor, canal }: { servidor: ServidorNaTela; canal: CanalNaTela }) {
  const [aberto, setAberto] = useState<'renomear' | 'apagar' | null>(null)
  const fechar = () => setAberto(null)
  if (servidor.papel !== 'dono') return null
  return (
    <>
      <Menu nome={`Opções de ${canal.nome}`} icone={<Ellipsis aria-hidden size={20} />}>
        <button type="button" onClick={() => setAberto('renomear')}>
          Renomear canal
        </button>
        <button type="button" onClick={() => setAberto('apagar')}>
          Apagar canal
        </button>
      </Menu>
      {aberto === 'renomear' && <DialogoCanal servidor={servidor} canal={canal} aoFechar={fechar} />}
      {aberto === 'apagar' && (
        <Dialogo
          titulo={`Apagar o canal ${canal.nome}?`}
          confirmar="Apagar"
          perigo
          aoConfirmar={() => acoes().apagarCanal(canal.id)}
          aoFechar={fechar}
        >
          <p>
            {canal.tipo === 'voz'
              ? 'Quem estiver na sala sai da chamada.'
              : 'Todas as mensagens dele somem para todos, e não dá para desfazer.'}
          </p>
        </Dialogo>
      )}
    </>
  )
}

interface PropsCanais {
  servidor: ServidorNaTela
  aberto?: number | 'pessoas'
  aoAbrir: (lugar: number | 'pessoas') => void
}

/** Os canais do servidor e a lista de pessoas. */
export function CanaisDoServidor({ servidor, aberto, aoAbrir }: PropsCanais) {
  const { chamada, disponivel } = useVoz()
  // As salas só aparecem quando dá para conversar nelas.
  const canais = servidor.canais.filter((c) => c.tipo === 'texto' || disponivel)
  return (
    <>
      <ul className="canais" aria-label="Canais">
        {canais.map((canal) => (
          <li key={canal.id}>
            <button type="button" aria-current={canal.id === aberto ? 'true' : undefined} onClick={() => aoAbrir(canal.id)}>
              {canal.tipo === 'voz' ? <Volume2 aria-hidden size={20} /> : <Hash aria-hidden size={20} />}
              <span>{canal.nome}</span>
              <Novas quantas={canal.novas} />
            </button>
            <PessoasNaSala
              pessoas={(chamada.estaEm({ canal: canal.id }) && chamada.estado.pessoas.length > 0 ? chamada.estado.pessoas : canal.pessoas) ?? []}
            />
          </li>
        ))}
        <li>
          <button type="button" aria-current={aberto === 'pessoas' ? 'true' : undefined} onClick={() => aoAbrir('pessoas')}>
            <Users aria-hidden size={20} />
            <span>Pessoas</span>
          </button>
        </li>
      </ul>
      {canais.length === 0 && <p className="sem-canais">Este servidor ainda não tem canais.</p>}
    </>
  )
}

/** Quem está no servidor, com o que cada papel pode fazer com cada pessoa. */
export function PessoasDoServidor({ servidor, aoFalhar }: { servidor: ServidorNaTela; aoFalhar: (erro: string) => void }) {
  const [membros, setMembros] = useState<MembroNaTela[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aberto, setAberto] = useState<{ acao: 'remover' | 'passar'; membro: MembroNaTela } | null>(null)

  useEffect(() => {
    let atual = true
    void acoes()
      .verMembros(servidor.id)
      .then((resultado) => {
        if (!atual) return
        setErro(resultado.ok ? null : resultado.erro)
        if (resultado.ok) setMembros(resultado.membros)
      })
    return () => {
      atual = false
    }
  }, [servidor.id, servidor.vez])

  const mudarPapel = async (membro: MembroNaTela, papel: Papel) => {
    const resultado = await acoes().mudarPapel(servidor.id, membro.id, papel)
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  if (!membros) return <p role={erro ? 'alert' : 'status'}>{erro ?? 'Buscando as pessoas…'}</p>

  const dono = servidor.papel === 'dono'
  const podeRemover = (m: MembroNaTela) => !m.eu && (dono || (servidor.papel === 'moderador' && m.papel === 'membro'))
  return (
    <div className="lista-amigos pessoas">
      <ul>
        {membros.map((m) => (
          <li key={m.id}>
            <Foto key={m.avatar} pessoa={m} />
            <div>
              <strong title={m.nome}>{m.nome}</strong>
              <p>
                {PAPEIS[m.papel]}
                {m.eu && ' (você)'}
              </p>
            </div>
            {podeRemover(m) && (
              <Menu nome={`Opções de ${m.nome}`} icone={<Ellipsis aria-hidden size={20} />}>
                {dono && (
                  <>
                    <button type="button" onClick={() => void mudarPapel(m, m.papel === 'membro' ? 'moderador' : 'membro')}>
                      {m.papel === 'membro' ? 'Tornar moderador' : 'Tirar de moderador'}
                    </button>
                    <button type="button" onClick={() => setAberto({ acao: 'passar', membro: m })}>
                      Passar o servidor
                    </button>
                  </>
                )}
                <button type="button" onClick={() => setAberto({ acao: 'remover', membro: m })}>
                  Remover do servidor
                </button>
              </Menu>
            )}
          </li>
        ))}
      </ul>
      {aberto?.acao === 'remover' && (
        <Dialogo
          titulo={`Remover ${aberto.membro.nome}?`}
          confirmar="Remover"
          perigo
          aoConfirmar={() => acoes().removerMembro(servidor.id, aberto.membro.id)}
          aoFechar={() => setAberto(null)}
        >
          <p>O convite atual também deixa de valer, para a pessoa não voltar com ele.</p>
        </Dialogo>
      )}
      {aberto?.acao === 'passar' && (
        <Dialogo
          titulo={`Passar o servidor para ${aberto.membro.nome}?`}
          confirmar="Passar"
          perigo
          aoConfirmar={() => acoes().mudarPapel(servidor.id, aberto.membro.id, 'dono')}
          aoFechar={() => setAberto(null)}
        >
          <p>Essa pessoa passa a mandar no servidor, e você vira moderador.</p>
        </Dialogo>
      )}
    </div>
  )
}
