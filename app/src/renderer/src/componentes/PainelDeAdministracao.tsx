import { Ellipsis, Flag, Search, Server, Users } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  PLANOS,
  SELOS_DE_SERVIDOR,
  VERIFICACOES,
  LETRAS_NA_DENUNCIA,
  type DenunciaAdministrada,
  type MembroAdministrado,
  type PessoaAdministrada,
  type Plano,
  type Resultado,
  type ResumoDaPlataforma,
  type ServidorAdministrado,
} from '../../../compartilhado/api'
import { separarCodigo } from '../../../compartilhado/convite'
import { contar, NOMES_DOS_LOGINS } from '../formato'
import { LinhaDaDenuncia } from './DenunciasDaAdministracao'
import { Dialogo } from './Dialogo'
import { Foto, Novas } from './ListaAmigos'
import { Menu } from './Menu'
import { descreverAssinatura, NOMES_DOS_PLANOS } from './Plano'
import { SimboloDoServidor } from './Servidores'
import { NomeDaPessoa, NomeDoServidor, NOMES_DOS_SELOS, Verificado, type Selo } from './Verificado'
import { localidade, t } from '../../../compartilhado/idioma'

/** Tempo sem digitar antes de buscar. */
const PAUSA_MS = 300
/** Zero é sem prazo. */
const PRAZOS: [number, string][] = [
  [7, t('7 dias')],
  [30, t('30 dias')],
  [90, t('90 dias')],
  [365, t('1 ano')],
  [0, t('Sem prazo, até você tirar')]
]

const acoes = () => window.kymera.administracao
const dia = (iso: string) => new Date(iso).toLocaleDateString(localidade())

type Aba = 'pessoas' | 'servidores' | 'denuncias'
const NOMES_DAS_ABAS: Record<Aba, string> = { pessoas: t('Pessoas'), servidores: t('Servidores'), denuncias: t('Denúncias') }
type Lista =
  | { aba: 'pessoas'; total: number; itens: PessoaAdministrada[] }
  | { aba: 'servidores'; total: number; itens: ServidorAdministrado[] }
  | { aba: 'denuncias'; total: number; itens: DenunciaAdministrada[] }

/** Contas, assinaturas, servidores e denúncias de toda a plataforma. Quem confere a permissão é o servidor. */
export function PainelDeAdministracao() {
  const [aba, setAba] = useState<Aba>('pessoas')
  const [busca, setBusca] = useState('')
  const [comSelo, setComSelo] = useState(false)
  const [decididas, setDecididas] = useState(false)
  const [resumo, setResumo] = useState<ResumoDaPlataforma | null>(null)
  const [lista, setLista] = useState<Lista | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  /** Só a última busca vale, mesmo que uma anterior responda depois. */
  const vez = useRef(0)

  const buscar = useCallback(async () => {
    const minha = ++vez.current
    const pedido = async (): Promise<Lista | string> => {
      if (aba === 'pessoas') {
        const r = await acoes().pessoas(busca, comSelo)
        return r.ok ? { aba, total: r.total, itens: r.pessoas } : r.erro
      }
      if (aba === 'denuncias') {
        const r = await acoes().denuncias(decididas)
        return r.ok ? { aba, total: r.total, itens: r.denuncias } : r.erro
      }
      const r = await acoes().servidores(busca, comSelo)
      return r.ok ? { aba, total: r.total, itens: r.servidores } : r.erro
    }
    const [novo, achado] = await Promise.all([acoes().resumo(), pedido()])
    if (minha !== vez.current) return
    if (novo.ok) setResumo(novo)
    if (typeof achado !== 'string') setLista(achado)
    setErro(typeof achado === 'string' ? achado : null)
  }, [aba, busca, comSelo, decididas])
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
          <Numero valor={resumo.pessoas} nome={resumo.pessoas === 1 ? t('Conta') : t('Contas')} />
          <Numero valor={resumo.assinantes} nome={resumo.assinantes === 1 ? t('Assinante') : t('Assinantes')} />
          <Numero valor={resumo.servidores} nome={resumo.servidores === 1 ? t('Servidor') : t('Servidores')} />
          <Numero valor={resumo.suspensas} nome={resumo.suspensas === 1 ? t('Suspensa') : t('Suspensas')} />
          <Numero valor={resumo.verificadas ?? 0} nome={t('Com selo')} />
        </dl>
      )}
      <fieldset className="partes">
        <legend className="so-leitor">{t('O que administrar')}</legend>
        <label>
          <input type="radio" name="administrar" checked={aba === 'pessoas'} onChange={() => trocarDeAba('pessoas')} />
          <Users aria-hidden size={18} />
          {t('Pessoas')}
        </label>
        <label>
          <input type="radio" name="administrar" checked={aba === 'servidores'} onChange={() => trocarDeAba('servidores')} />
          <Server aria-hidden size={18} />
          {t('Servidores')}
        </label>
        <label>
          <input type="radio" name="administrar" checked={aba === 'denuncias'} onChange={() => trocarDeAba('denuncias')} />
          <Flag aria-hidden size={18} />
          {t('Denúncias')}
          {(resumo?.denuncias ?? 0) > 0 && <Novas quantas={resumo!.denuncias} />}
        </label>
      </fieldset>
      {aba === 'denuncias' ? (
        <label className="so-com-selo">
          <input type="checkbox" checked={decididas} onChange={(e) => setDecididas(e.target.checked)} />
          {t('Já decididas')}
        </label>
      ) : (
        <>
          <label className="procurar">
            <Search aria-hidden size={18} />
            <input
              type="search"
              value={busca}
              maxLength={40}
              aria-label={aba === 'pessoas' ? t('Procurar pessoa') : t('Procurar servidor')}
              placeholder={aba === 'pessoas' ? t('Nome ou código de amigo') : t('Nome do servidor ou do dono')}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
          <label className="so-com-selo">
            <input type="checkbox" checked={comSelo} onChange={(e) => setComSelo(e.target.checked)} />
            {t('Só com selo de verificação')}
          </label>
        </>
      )}
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {!mostrada && !erro && <p role="status">{t('Buscando…')}</p>}
      {mostrada && (
        <div className="lista-amigos pessoas">
          <ul aria-label={NOMES_DAS_ABAS[aba]}>
            {mostrada.aba === 'pessoas'
              ? mostrada.itens.map((p) => <LinhaDaPessoa key={p.id} pessoa={p} aoMudar={buscar} />)
              : mostrada.aba === 'denuncias'
                ? mostrada.itens.map((d) => <LinhaDaDenuncia key={d.id} denuncia={d} aoMudar={buscar} />)
                : mostrada.itens.map((s) => <LinhaDoServidor key={s.id} servidor={s} aoMudar={buscar} />)}
          </ul>
          {mostrada.total === 0 && <p className="nota">{aba === 'denuncias' && !decididas ? t('Nenhuma denúncia para analisar.') : t('Nada encontrado.')}</p>}
          {mostrada.total > mostrada.itens.length && (
            <p className="nota">
              {t('Mostrando {quantos} de {total}.', { quantos: mostrada.itens.length, total: mostrada.total.toLocaleString(localidade()) })}{' '}
              {aba === 'denuncias' ? t('As outras aparecem conforme você decide.') : t('Procure pelo nome para achar o resto.')}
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
      <dd>{valor.toLocaleString(localidade())}</dd>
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
  const [aberto, setAberto] = useState<'assinatura' | 'selo' | 'suspender' | 'apagar' | null>(null)
  const { id, nome, administra, suspensa, suspensaAte, assinatura, seloPausado } = pessoa
  const [motivo, setMotivo] = useState('')
  // O de identidade não sai daqui.
  const dado = VERIFICACOES.find((v) => v === (seloPausado?.verificacao ?? pessoa.verificacao)) ?? null
  const fechar = () => setAberto(null)
  return (
    <li>
      <Foto key={pessoa.avatar} pessoa={pessoa} />
      <div>
        <strong title={nome}>
          <NomeDaPessoa pessoa={pessoa} />
        </strong>
        <p>
          {administra
            ? t('Administração')
            : [suspensa && (suspensaAte ? t('Suspensa até {dia}', { dia: dia(suspensaAte) }) : t('Suspensa')), assinatura ? descreverAssinatura(assinatura) : t('Gratuito')].filter(Boolean).join(' · ')}
        </p>
        <p>
          {t('{codigo} · {formas} · Desde {dia}', { codigo: separarCodigo(pessoa.codigo), formas: pessoa.logins.map((l) => NOMES_DOS_LOGINS[l] ?? l).join(', '), dia: dia(pessoa.criadaEm) })}
        </p>
        {seloPausado && (
          <SeloParado selo={NOMES_DOS_SELOS[seloPausado.verificacao]} nome={seloPausado.nome} />
        )}
      </div>
      <Menu nome={t('Opções de {nome}', { nome })} icone={<Ellipsis aria-hidden size={20} />} naLinha>
        <button type="button" onClick={() => setAberto('selo')}>
          {dado ? t('Mudar selo') : t('Dar selo')}
        </button>
        {!administra && (
          <>
            <button type="button" onClick={() => setAberto('assinatura')}>
              {assinatura ? t('Mudar assinatura') : t('Dar assinatura')}
            </button>
            <button type="button" onClick={() => setAberto('suspender')}>
              {suspensa ? t('Reativar conta') : t('Suspender conta')}
            </button>
            <button type="button" onClick={() => setAberto('apagar')}>
              {t('Apagar conta')}
            </button>
          </>
        )}
      </Menu>
      {aberto === 'selo' && (
        <DialogoSelo
          nome={nome}
          atual={dado}
          parado={seloPausado?.nome}
          opcoes={VERIFICACOES}
          aviso={(selo) =>
            selo === 'staff'
              ? t('O selo não dá nenhum poder no Kymera.')
              : t('Antes de salvar, confirme por um canal oficial da pessoa ou da empresa que esta conta é mesmo dela.')
          }
          salvar={(selo) => eBuscar(acoes().verificar(id, nome, selo), aoMudar)}
          aoFechar={fechar}
        />
      )}
      {aberto === 'assinatura' && <DialogoAssinatura pessoa={pessoa} aoMudar={aoMudar} aoFechar={fechar} />}
      {aberto === 'suspender' && (
        <Dialogo
          titulo={suspensa ? t('Reativar {nome}?', { nome }) : t('Suspender {nome}?', { nome })}
          confirmar={suspensa ? t('Reativar') : t('Suspender')}
          perigo={!suspensa}
          aoConfirmar={() => eBuscar(acoes().suspender(id, !suspensa, suspensa ? undefined : motivo.trim()), aoMudar)}
          aoFechar={fechar}
        >
          <p>
            {suspensa
              ? t('A pessoa volta a entrar, com tudo o que tinha antes.')
              : t('A pessoa sai do Kymera na hora e não entra mais com esta conta. Nada é apagado, e você pode reativar quando quiser.')}
          </p>
          {!suspensa && (
            <label className="campo">
              {t('Motivo')}
              <textarea rows={2} required maxLength={LETRAS_NA_DENUNCIA} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
              <small>{t('A pessoa lê este texto ao tentar entrar.')}</small>
            </label>
          )}
        </Dialogo>
      )}
      {aberto === 'apagar' && (
        <DialogoApagar
          titulo={t('Apagar a conta de {nome}?', { nome })}
          nome={nome}
          apagar={() => eBuscar(acoes().apagarPessoa(id), aoMudar)}
          aoFechar={fechar}
        >
          {t('As formas de entrar, os amigos, as conversas e as mensagens somem, e não dá para desfazer. A pessoa ainda pode criar uma conta nova. Para impedir a entrada, suspenda a conta.')}
        </DialogoApagar>
      )}
    </li>
  )
}

const PARA_QUEM: Record<Selo, string> = {
  criador: t('Azul. Quem cria conteúdo.'),
  personalidade: t('Azul. Pessoas relevantes e famosas.'),
  parceiro: t('Dourado. Publishers, developers e empresas parceiras.'),
  staff: t('Vermelho. Quem trabalha ou modera na plataforma.'),
  identidade: t('Preto e branco. Quem verificou a identidade.'),
  comunidade: t('Azul. Comunidades relevantes que seguem as regras dos servidores.'),
  oficial: t('Dourado. Jogos, publishers, developers e empresas parceiras.')
}

/** O selo confirma um nome. Com outro, ele some para todos até a administração confirmar de novo. */
function SeloParado({ selo, nome }: { selo: string; nome: string }) {
  return (
    <p className="selo-parado">
      {t('{selo}: parado, porque o nome confirmado era “{nome}”', { selo, nome })}
    </p>
  )
}

function DialogoSelo<S extends Selo>({ nome, atual, parado, opcoes, aviso, salvar, aoFechar }: {
  nome: string
  atual: S | null
  parado: string | undefined
  opcoes: readonly S[]
  /** O que conferir antes de dar cada selo. */
  aviso: (selo: S) => string
  salvar: (selo: S | null) => Promise<Resultado>
  aoFechar: () => void
}) {
  const [selo, setSelo] = useState<S | ''>(atual ?? opcoes[0]!)
  return (
    <Dialogo titulo={t('Selo de {nome}', { nome })} confirmar={t('Salvar')} aoConfirmar={() => salvar(selo || null)} aoFechar={aoFechar}>
      {atual && parado && <SeloParado selo={NOMES_DOS_SELOS[atual]} nome={parado} />}
      <fieldset className="escolher-selo">
        <legend className="so-leitor">{t('Selo')}</legend>
        {opcoes.map((s) => (
          <label key={s}>
            <input type="radio" name="selo" checked={selo === s} onChange={() => setSelo(s)} />
            <Verificado selo={s} solto size={22} />
            <span>
              {NOMES_DOS_SELOS[s]}
              <small>{PARA_QUEM[s]}</small>
            </span>
          </label>
        ))}
        {atual && (
          <label>
            <input type="radio" name="selo" checked={selo === ''} onChange={() => setSelo('')} />
            {t('Nenhum, tirar o selo')}
          </label>
        )}
      </fieldset>
      <p className="dica">
        {selo ? t('{aviso} O selo vale para o nome {nome} e para de aparecer se ele mudar.', { aviso: aviso(selo), nome }) : t('O selo some para todos.')}
      </p>
    </Dialogo>
  )
}

function DialogoAssinatura({ pessoa, aoMudar, aoFechar }: { pessoa: PessoaAdministrada; aoFechar: () => void } & Mudar) {
  const { id, nome, assinatura } = pessoa
  const [plano, setPlano] = useState<Plano | ''>(assinatura?.plano ?? 'plus')
  const [dias, setDias] = useState(30)
  return (
    <Dialogo
      titulo={t('Assinatura de {nome}', { nome })}
      confirmar={t('Salvar')}
      aoConfirmar={() => eBuscar(acoes().assinar(id, plano || null, plano && dias ? dias : null), aoMudar)}
      aoFechar={aoFechar}
    >
      {assinatura && <p>{t('Agora: {assinatura}.', { assinatura: descreverAssinatura(assinatura) })}</p>}
      <label className="campo">
        {t('Plano')}
        <select value={plano} onChange={(e) => setPlano(e.target.value as Plano | '')}>
          {PLANOS.map((p) => (
            <option key={p} value={p}>
              {NOMES_DOS_PLANOS[p]}
            </option>
          ))}
          {assinatura && <option value="">{t('Nenhum, tirar a assinatura')}</option>}
        </select>
      </label>
      {plano && (
        <label className="campo">
          {t('Vale por')}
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
        {plano ? t('O prazo conta a partir de agora. ') : ''}{t('A pessoa vê a mudança no perfil quando abrir o Kymera de novo.')}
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
    <Dialogo titulo={titulo} confirmar={t('Apagar')} perigo ocupado={escrito.trim() !== nome.trim()} aoConfirmar={apagar} aoFechar={aoFechar}>
      <p>{children}</p>
      <label className="campo">
        {t('Para confirmar, escreva {nome}', { nome })}
        <input value={escrito} autoComplete="off" onChange={(e) => setEscrito(e.target.value)} />
      </label>
    </Dialogo>
  )
}

function LinhaDoServidor({ servidor, aoMudar }: { servidor: ServidorAdministrado } & Mudar) {
  const [aberto, setAberto] = useState<'selo' | 'dono' | 'remover' | 'apagar' | null>(null)
  const { id, nome, seloPausado } = servidor
  const dado = servidor.selo ?? seloPausado?.selo ?? null
  const fechar = () => setAberto(null)
  return (
    <li>
      <SimboloDoServidor servidor={servidor} />
      <div>
        <strong title={nome}>
          <NomeDoServidor servidor={servidor} />
        </strong>
        <p>{t('Dono: {dono}', { dono: servidor.dono })}</p>
        <p>
          {t('{quantos} · Desde {dia}', { quantos: contar(servidor.pessoas, t('pessoa'), t('pessoas')), dia: dia(servidor.criadoEm) })}
        </p>
        {seloPausado && <SeloParado selo={NOMES_DOS_SELOS[seloPausado.selo]} nome={seloPausado.nome} />}
      </div>
      <Menu nome={t('Opções de {nome}', { nome })} icone={<Ellipsis aria-hidden size={20} />} naLinha>
        <button type="button" onClick={() => setAberto('selo')}>
          {dado ? t('Mudar selo') : t('Dar selo')}
        </button>
        {servidor.pessoas > 1 && (
          <>
            <button type="button" onClick={() => setAberto('dono')}>
              {t('Trocar o dono')}
            </button>
            <button type="button" onClick={() => setAberto('remover')}>
              {t('Remover uma pessoa')}
            </button>
          </>
        )}
        <button type="button" onClick={() => setAberto('apagar')}>
          {t('Apagar servidor')}
        </button>
      </Menu>
      {aberto === 'selo' && (
        <DialogoSelo
          nome={nome}
          atual={dado}
          parado={seloPausado?.nome}
          opcoes={SELOS_DE_SERVIDOR}
          aviso={(selo) =>
            selo === 'oficial'
              ? t('Antes de salvar, confirme com a empresa, por um canal oficial, que o servidor de {dono} é mesmo dela.', { dono: servidor.dono })
              : t('Antes de salvar, confira se o servidor segue as regras.')
          }
          salvar={(selo) => eBuscar(acoes().selarServidor(id, nome, selo), aoMudar)}
          aoFechar={fechar}
        />
      )}
      {(aberto === 'dono' || aberto === 'remover') && (
        <DialogoDoMembro servidor={servidor} acao={aberto} aoMudar={aoMudar} aoFechar={fechar} />
      )}
      {aberto === 'apagar' && (
        <DialogoApagar
          titulo={t('Apagar {nome}?', { nome })}
          nome={nome}
          apagar={() => eBuscar(acoes().apagarServidor(id), aoMudar)}
          aoFechar={fechar}
        >
          {t('Os canais e todas as mensagens somem para todo mundo, e não dá para desfazer.')}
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
    if (!escolhido) return { ok: false, erro: t('Escolha uma pessoa.') }
    const pedido = acao === 'dono' ? acoes().trocarDono(servidor.id, escolhido) : acoes().removerMembro(servidor.id, escolhido)
    return eBuscar(pedido, aoMudar)
  }
  return (
    <Dialogo
      titulo={acao === 'dono' ? t('Novo dono de {nome}', { nome: servidor.nome }) : t('Remover de {nome}', { nome: servidor.nome })}
      confirmar={acao === 'dono' ? t('Trocar o dono') : t('Remover')}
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
      {!membros && !erro && <p role="status">{t('Buscando as pessoas…')}</p>}
      {membros && (
        <fieldset className="lista-de-escolha">
          <legend>{t('Quem?')}</legend>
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
          ? t('Quem é dono agora vira moderador.')
          : t('Os convites do servidor também deixam de valer, para a pessoa não voltar com eles.')}
      </p>
    </Dialogo>
  )
}
