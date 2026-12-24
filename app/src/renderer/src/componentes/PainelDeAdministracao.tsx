import { Ellipsis, Search, Server, Users } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  PLANOS,
  type MembroAdministrado,
  type PessoaAdministrada,
  type Plano,
  type Resultado,
  type ResumoDaPlataforma,
  type ServidorAdministrado
} from '../../../compartilhado/api'
import { separarCodigo } from '../../../compartilhado/convite'
import { contar, NOMES_DOS_LOGINS } from '../formato'
import { Dialogo } from './Dialogo'
import { Foto } from './ListaAmigos'
import { Menu } from './Menu'
import { descreverAssinatura, NOMES_DOS_PLANOS } from './Plano'
import { SimboloDoServidor } from './Servidores'

/** Tempo sem digitar antes de buscar. */
const PAUSA_MS = 300
/** Zero é sem prazo. */
const PRAZOS: [number, string][] = [
  [7, '7 dias'],
  [30, '30 dias'],
  [90, '90 dias'],
  [365, '1 ano'],
  [0, 'Sem prazo, até você tirar']
]

const acoes = () => window.kymera.administracao
const dia = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')

type Aba = 'pessoas' | 'servidores'
type Lista =
  | { aba: 'pessoas'; total: number; itens: PessoaAdministrada[] }
  | { aba: 'servidores'; total: number; itens: ServidorAdministrado[] }

/** Contas, assinaturas e servidores de toda a plataforma. Quem confere a permissão é o servidor. */
export function PainelDeAdministracao() {
  const [aba, setAba] = useState<Aba>('pessoas')
  const [busca, setBusca] = useState('')
  const [resumo, setResumo] = useState<ResumoDaPlataforma | null>(null)
  const [lista, setLista] = useState<Lista | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  /** Só a última busca vale, mesmo que uma anterior responda depois. */
  const vez = useRef(0)

  const buscar = useCallback(async () => {
    const minha = ++vez.current
    const pedido = async (): Promise<Lista | string> => {
      if (aba === 'pessoas') {
        const r = await acoes().pessoas(busca)
        return r.ok ? { aba, total: r.total, itens: r.pessoas } : r.erro
      }
      const r = await acoes().servidores(busca)
      return r.ok ? { aba, total: r.total, itens: r.servidores } : r.erro
    }
    const [novo, achado] = await Promise.all([acoes().resumo(), pedido()])
    if (minha !== vez.current) return
    if (novo.ok) setResumo(novo)
    if (typeof achado !== 'string') setLista(achado)
    setErro(typeof achado === 'string' ? achado : null)
  }, [aba, busca])
  useEffect(() => {
    const espera = setTimeout(() => void buscar(), busca ? PAUSA_MS : 0)
    return () => {
      clearTimeout(espera)
      vez.current++
    }
  }, [buscar, busca])

  /** O que se procurou em uma parte não serve para a outra. */
  const trocarDeAba = (nova: Aba) => {
    setAba(nova)
    setBusca('')
  }

  const mostrada = lista?.aba === aba ? lista : null
  return (
    <div className="administracao">
      {resumo && (
        <dl className="resumo">
          <Numero valor={resumo.pessoas} nome={resumo.pessoas === 1 ? 'Conta' : 'Contas'} />
          <Numero valor={resumo.assinantes} nome={resumo.assinantes === 1 ? 'Assinante' : 'Assinantes'} />
          <Numero valor={resumo.servidores} nome={resumo.servidores === 1 ? 'Servidor' : 'Servidores'} />
          <Numero valor={resumo.suspensas} nome={resumo.suspensas === 1 ? 'Suspensa' : 'Suspensas'} />
        </dl>
      )}
      <fieldset className="partes">
        <legend className="so-leitor">O que administrar</legend>
        <label>
          <input type="radio" name="administrar" checked={aba === 'pessoas'} onChange={() => trocarDeAba('pessoas')} />
          <Users aria-hidden size={18} />
          Pessoas
        </label>
        <label>
          <input type="radio" name="administrar" checked={aba === 'servidores'} onChange={() => trocarDeAba('servidores')} />
          <Server aria-hidden size={18} />
          Servidores
        </label>
      </fieldset>
      <label className="procurar">
        <Search aria-hidden size={18} />
        <input
          type="search"
          value={busca}
          maxLength={40}
          aria-label={aba === 'pessoas' ? 'Procurar pessoa' : 'Procurar servidor'}
          placeholder={aba === 'pessoas' ? 'Nome ou código de amigo' : 'Nome do servidor ou do dono'}
          onChange={(e) => setBusca(e.target.value)}
        />
      </label>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {!mostrada && !erro && <p role="status">Buscando…</p>}
      {mostrada && (
        <div className="lista-amigos pessoas">
          <ul aria-label={aba === 'pessoas' ? 'Pessoas' : 'Servidores'}>
            {mostrada.aba === 'pessoas'
              ? mostrada.itens.map((p) => <LinhaDaPessoa key={p.id} pessoa={p} aoMudar={buscar} />)
              : mostrada.itens.map((s) => <LinhaDoServidor key={s.id} servidor={s} aoMudar={buscar} />)}
          </ul>
          {mostrada.total === 0 && <p className="nota">Nada encontrado.</p>}
          {mostrada.total > mostrada.itens.length && (
            <p className="nota">
              Mostrando {mostrada.itens.length} de {mostrada.total.toLocaleString('pt-BR')}. Procure pelo nome para achar o resto.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function Numero({ valor, nome }: { valor: number; nome: string }) {
  return (
    <div>
      <dt>{nome}</dt>
      <dd>{valor.toLocaleString('pt-BR')}</dd>
    </div>
  )
}

interface Mudar {
  /** Busca a lista de novo. */
  aoMudar: () => Promise<void>
}
/** Depois de dar certo, espera a lista nova para o diálogo fechar já com ela embaixo. */
const eBuscar = async (pedido: Promise<Resultado>, aoMudar: () => Promise<void>): Promise<Resultado> => {
  const resultado = await pedido
  if (resultado.ok) await aoMudar()
  return resultado
}

function LinhaDaPessoa({ pessoa, aoMudar }: { pessoa: PessoaAdministrada } & Mudar) {
  const [aberto, setAberto] = useState<'assinatura' | 'suspender' | 'apagar' | null>(null)
  const { id, nome, administra, suspensa, assinatura } = pessoa
  const fechar = () => setAberto(null)
  return (
    <li>
      <Foto key={pessoa.avatar} pessoa={pessoa} />
      <div>
        <strong title={nome}>{nome}</strong>
        <p>
          {administra
            ? 'Administração'
            : [suspensa && 'Suspensa', assinatura ? descreverAssinatura(assinatura) : 'Gratuito'].filter(Boolean).join(' · ')}
        </p>
        <p>
          {separarCodigo(pessoa.codigo)} · {pessoa.logins.map((l) => NOMES_DOS_LOGINS[l] ?? l).join(', ')} · Desde {dia(pessoa.criadaEm)}
        </p>
      </div>
      {!administra && (
        <Menu nome={`Opções de ${nome}`} icone={<Ellipsis aria-hidden size={20} />} naLinha>
          <button type="button" onClick={() => setAberto('assinatura')}>
            {assinatura ? 'Mudar assinatura' : 'Dar assinatura'}
          </button>
          <button type="button" onClick={() => setAberto('suspender')}>
            {suspensa ? 'Reativar conta' : 'Suspender conta'}
          </button>
          <button type="button" onClick={() => setAberto('apagar')}>
            Apagar conta
          </button>
        </Menu>
      )}
      {aberto === 'assinatura' && <DialogoAssinatura pessoa={pessoa} aoMudar={aoMudar} aoFechar={fechar} />}
      {aberto === 'suspender' && (
        <Dialogo
          titulo={suspensa ? `Reativar ${nome}?` : `Suspender ${nome}?`}
          confirmar={suspensa ? 'Reativar' : 'Suspender'}
          perigo={!suspensa}
          aoConfirmar={() => eBuscar(acoes().suspender(id, !suspensa), aoMudar)}
          aoFechar={fechar}
        >
          <p>
            {suspensa
              ? 'A pessoa volta a entrar, com tudo o que tinha antes.'
              : 'A pessoa sai do Kymera na hora e não entra mais com esta conta. Nada é apagado, e você pode reativar quando quiser.'}
          </p>
        </Dialogo>
      )}
      {aberto === 'apagar' && (
        <DialogoApagar
          titulo={`Apagar a conta de ${nome}?`}
          nome={nome}
          apagar={() => eBuscar(acoes().apagarPessoa(id), aoMudar)}
          aoFechar={fechar}
        >
          As formas de entrar, os amigos, as conversas e as mensagens somem, e não dá para desfazer. A pessoa ainda pode
          criar uma conta nova. Para impedir a entrada, suspenda a conta.
        </DialogoApagar>
      )}
    </li>
  )
}

function DialogoAssinatura({ pessoa, aoMudar, aoFechar }: { pessoa: PessoaAdministrada; aoFechar: () => void } & Mudar) {
  const { id, nome, assinatura } = pessoa
  const [plano, setPlano] = useState<Plano | ''>(assinatura?.plano ?? 'plus')
  const [dias, setDias] = useState(30)
  return (
    <Dialogo
      titulo={`Assinatura de ${nome}`}
      confirmar="Salvar"
      aoConfirmar={() => eBuscar(acoes().assinar(id, plano || null, plano && dias ? dias : null), aoMudar)}
      aoFechar={aoFechar}
    >
      {assinatura && <p>Agora: {descreverAssinatura(assinatura)}.</p>}
      <label className="campo">
        Plano
        <select value={plano} onChange={(e) => setPlano(e.target.value as Plano | '')}>
          {PLANOS.map((p) => (
            <option key={p} value={p}>
              {NOMES_DOS_PLANOS[p]}
            </option>
          ))}
          {assinatura && <option value="">Nenhum, tirar a assinatura</option>}
        </select>
      </label>
      {plano && (
        <label className="campo">
          Vale por
          <select value={dias} onChange={(e) => setDias(Number(e.target.value))}>
            {PRAZOS.map(([valor, texto]) => (
              <option key={valor} value={valor}>
                {texto}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="dica">
        {plano ? 'O prazo conta a partir de agora. ' : ''}A pessoa vê a mudança no perfil quando abrir o Kymera de novo.
      </p>
    </Dialogo>
  )
}

interface PropsApagar {
  titulo: string
  nome: string
  apagar: () => Promise<Resultado>
  aoFechar: () => void
  children: string | string[]
}

/** O que não dá para desfazer pede o nome escrito, para um toque errado não bastar. */
function DialogoApagar({ titulo, nome, apagar, aoFechar, children }: PropsApagar) {
  const [escrito, setEscrito] = useState('')
  return (
    <Dialogo titulo={titulo} confirmar="Apagar" perigo ocupado={escrito.trim() !== nome.trim()} aoConfirmar={apagar} aoFechar={aoFechar}>
      <p>{children}</p>
      <label className="campo">
        Para confirmar, escreva {nome}
        <input value={escrito} autoComplete="off" onChange={(e) => setEscrito(e.target.value)} />
      </label>
    </Dialogo>
  )
}

function LinhaDoServidor({ servidor, aoMudar }: { servidor: ServidorAdministrado } & Mudar) {
  const [aberto, setAberto] = useState<'dono' | 'remover' | 'apagar' | null>(null)
  const { id, nome } = servidor
  const fechar = () => setAberto(null)
  return (
    <li>
      <SimboloDoServidor servidor={servidor} />
      <div>
        <strong title={nome}>{nome}</strong>
        <p>Dono: {servidor.dono}</p>
        <p>
          {contar(servidor.pessoas, 'pessoa', 'pessoas')} · Desde {dia(servidor.criadoEm)}
        </p>
      </div>
      <Menu nome={`Opções de ${nome}`} icone={<Ellipsis aria-hidden size={20} />} naLinha>
        {servidor.pessoas > 1 && (
          <>
            <button type="button" onClick={() => setAberto('dono')}>
              Trocar o dono
            </button>
            <button type="button" onClick={() => setAberto('remover')}>
              Remover uma pessoa
            </button>
          </>
        )}
        <button type="button" onClick={() => setAberto('apagar')}>
          Apagar servidor
        </button>
      </Menu>
      {(aberto === 'dono' || aberto === 'remover') && (
        <DialogoDoMembro servidor={servidor} acao={aberto} aoMudar={aoMudar} aoFechar={fechar} />
      )}
      {aberto === 'apagar' && (
        <DialogoApagar
          titulo={`Apagar ${nome}?`}
          nome={nome}
          apagar={() => eBuscar(acoes().apagarServidor(id), aoMudar)}
          aoFechar={fechar}
        >
          Os canais e todas as mensagens somem para todo mundo, e não dá para desfazer.
        </DialogoApagar>
      )}
    </li>
  )
}

interface PropsMembro extends Mudar {
  servidor: ServidorAdministrado
  acao: 'dono' | 'remover'
  aoFechar: () => void
}

/** Escolhe alguém do servidor, menos quem já é o dono. */
function DialogoDoMembro({ servidor, acao, aoMudar, aoFechar }: PropsMembro) {
  const [membros, setMembros] = useState<MembroAdministrado[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [escolhido, setEscolhido] = useState<string | null>(null)
  useEffect(() => {
    void acoes()
      .membros(servidor.id)
      .then((r) => (r.ok ? setMembros(r.membros.filter((m) => m.papel !== 'dono')) : setErro(r.erro)))
  }, [servidor.id])
  const confirmar = async (): Promise<Resultado> => {
    if (!escolhido) return { ok: false, erro: 'Escolha uma pessoa.' }
    const pedido = acao === 'dono' ? acoes().trocarDono(servidor.id, escolhido) : acoes().removerMembro(servidor.id, escolhido)
    return eBuscar(pedido, aoMudar)
  }
  return (
    <Dialogo
      titulo={acao === 'dono' ? `Novo dono de ${servidor.nome}` : `Remover de ${servidor.nome}`}
      confirmar={acao === 'dono' ? 'Trocar o dono' : 'Remover'}
      perigo={acao === 'remover'}
      ocupado={escolhido === null}
      aoConfirmar={confirmar}
      aoFechar={aoFechar}
    >
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {!membros && !erro && <p role="status">Buscando as pessoas…</p>}
      {membros && (
        <fieldset className="lista-de-escolha">
          <legend>Quem?</legend>
          {membros.map((m) => (
            <label key={m.id}>
              <input type="radio" name="membro" checked={m.id === escolhido} onChange={() => setEscolhido(m.id)} />
              <Foto key={m.avatar} pessoa={m} />
              <span>{m.nome}</span>
            </label>
          ))}
        </fieldset>
      )}
      <p className="dica">
        {acao === 'dono'
          ? 'Quem é dono agora vira moderador.'
          : 'Os convites do servidor também deixam de valer, para a pessoa não voltar com eles.'}
      </p>
    </Dialogo>
  )
}
