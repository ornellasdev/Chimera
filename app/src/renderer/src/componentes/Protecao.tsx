import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  LETRAS_NA_DENUNCIA,
  MOTIVOS_DA_DENUNCIA,
  type DenunciaNaTela,
  type MotivoDaDenuncia,
  type PessoaNaTela,
  type Resultado,
  type TipoDaDenuncia
} from '../../../compartilhado/api'
import { contar } from '../formato'
import { ContextoDaProtecao, useProtecao, type AlvoDaDenuncia, type Protecao } from '../useProtecao'
import { Dialogo } from './Dialogo'
import { Foto } from './ListaAmigos'
import { NomeDaPessoa } from './Verificado'

export const NOMES_DOS_MOTIVOS: Record<MotivoDaDenuncia, string> = {
  assedio: 'Assédio, ameaça ou perseguição',
  odio: 'Ódio ou discriminação',
  menor: 'Abuso de criança ou adolescente',
  intima: 'Imagem íntima sem autorização',
  crime: 'Crime ou organização criminosa',
  sexual: 'Conteúdo sexual ou violento',
  autoral: 'Direitos autorais',
  golpe: 'Golpe ou spam',
  falsa: 'Se passa por outra pessoa',
  idade: 'Parece ser menor de idade',
  outro: 'Outro motivo'
}
export const NOMES_DOS_TIPOS: Record<TipoDaDenuncia, string> = {
  conversa: 'Mensagem em uma conversa',
  canal: 'Mensagem em um servidor',
  analise: 'Análise',
  pessoa: 'Perfil',
  servidor: 'Servidor'
}

/** As decisões não são urgentes, e cada busca é uma chamada do plano grátis. */
const INTERVALO_MS = 30 * 60_000
const api = () => window.kymera.protecao

type Aberto = { denunciar: AlvoDaDenuncia } | { bloquear: PessoaNaTela } | 'denuncias'

/** Denunciar e bloquear, com os mesmos diálogos em todas as telas do computador e do celular. */
export function ProvedorDeProtecao({ entrou, aoFalhar, children }: { entrou: boolean; aoFalhar: (erro: string) => void; children: ReactNode }) {
  const [bloqueadas, setBloqueadas] = useState<PessoaNaTela[]>([])
  const [denuncias, setDenuncias] = useState<DenunciaNaTela[]>([])
  const [aberto, setAberto] = useState<Aberto | null>(null)

  const buscarBloqueadas = useCallback(async () => {
    const r = await api().bloqueadas()
    if (r.ok) setBloqueadas(r.pessoas)
  }, [])
  const buscarDenuncias = useCallback(async () => {
    const r = await api().denuncias()
    if (!r.ok) return
    setDenuncias(r.denuncias)
    // Uma decisão nova aparece sozinha, mas não por cima do que a pessoa está fazendo.
    if (r.denuncias.some((d) => d.nova) && !document.querySelector('dialog[open]')) setAberto('denuncias')
  }, [])
  useEffect(() => {
    if (!entrou) return
    void buscarBloqueadas()
    void buscarDenuncias()
    const espera = setInterval(() => document.visibilityState === 'visible' && void buscarDenuncias(), INTERVALO_MS)
    return () => clearInterval(espera)
  }, [entrou, buscarBloqueadas, buscarDenuncias])

  const bloquear = async (pessoa: PessoaNaTela): Promise<Resultado> => {
    const r = await api().bloquear(pessoa.id)
    if (r.ok) await buscarBloqueadas()
    return r
  }
  const desbloquear = async (pessoa: PessoaNaTela) => {
    const r = await api().desbloquear(pessoa.id)
    if (r.ok) await buscarBloqueadas()
    else aoFalhar(r.erro)
  }
  const fechar = () => setAberto(null)
  const valor = useMemo<Protecao | null>(
    () =>
      entrou
        ? {
            bloqueadas,
            denuncias,
            denunciar: (alvo) => setAberto({ denunciar: alvo }),
            bloquear: (pessoa) => setAberto({ bloquear: pessoa }),
            desbloquear: (pessoa) => void desbloquear(pessoa),
            verDenuncias: () => setAberto('denuncias')
          }
        : null,
    [entrou, bloqueadas, denuncias]
  )
  return (
    <ContextoDaProtecao value={valor}>
      {children}
      {aberto === 'denuncias' && (
        <DialogoDenuncias
          denuncias={denuncias}
          aoMudar={buscarDenuncias}
          aoFechar={() => {
            fechar()
            if (!denuncias.some((d) => d.nova)) return
            setDenuncias((lista) => lista.map((d) => ({ ...d, nova: false })))
            void api().marcarVistas()
          }}
        />
      )}
      {aberto && typeof aberto === 'object' && 'bloquear' in aberto && (
        <Dialogo
          titulo={`Bloquear ${aberto.bloquear.nome}?`}
          confirmar="Bloquear"
          perigo
          aoConfirmar={() => bloquear(aberto.bloquear)}
          aoFechar={fechar}
        >
          <p>
            Vocês deixam de ser amigos, e essa pessoa não consegue mais mandar pedidos, mensagens, chamadas nem convites para
            você. Nos servidores em comum, as mensagens dela ficam escondidas.
          </p>
          <p>Ela não é avisada. Você pode desbloquear nas configurações.</p>
        </Dialogo>
      )}
      {aberto && typeof aberto === 'object' && 'denunciar' in aberto && (
        <DialogoDenunciar
          alvo={aberto.denunciar}
          jaBloqueada={bloqueadas.some((p) => p.id === aberto.denunciar.pessoa?.id)}
          bloquear={bloquear}
          aoEnviar={buscarDenuncias}
          aoFechar={fechar}
        />
      )}
    </ContextoDaProtecao>
  )
}

const TITULOS: Record<TipoDaDenuncia, (alvo: AlvoDaDenuncia) => string> = {
  conversa: ({ pessoa }) => `Denunciar a mensagem de ${pessoa?.nome}`,
  canal: ({ pessoa }) => `Denunciar a mensagem de ${pessoa?.nome}`,
  analise: ({ pessoa }) => `Denunciar a análise de ${pessoa?.nome}`,
  pessoa: ({ pessoa }) => `Denunciar ${pessoa?.nome}`,
  servidor: ({ servidor }) => `Denunciar o servidor ${servidor}`
}
/** O que a administração recebe. */
const O_QUE_VAI: Record<TipoDaDenuncia, string> = {
  conversa: 'só esta mensagem, com as imagens dela. O resto da conversa continua só entre vocês',
  canal: 'só esta mensagem, com as imagens dela, e o nome do canal. O resto da conversa não vai junto',
  analise: 'só esta análise',
  pessoa: 'o nome, a foto e a descrição do perfil. Suas conversas não vão junto',
  servidor: 'o nome e o símbolo do servidor. As mensagens não vão junto'
}

interface PropsDeDenunciar {
  alvo: AlvoDaDenuncia
  jaBloqueada: boolean
  bloquear: (pessoa: PessoaNaTela) => Promise<Resultado>
  aoEnviar: () => Promise<void>
  aoFechar: () => void
}

function DialogoDenunciar({ alvo, jaBloqueada, bloquear, aoEnviar, aoFechar }: PropsDeDenunciar) {
  const [motivo, setMotivo] = useState<MotivoDaDenuncia | null>(null)
  const [texto, setTexto] = useState('')
  const [bloqueia, setBloqueia] = useState(false)
  /** A denúncia chegou. O erro é do bloqueio, que vem depois dela. */
  const [enviada, setEnviada] = useState<{ erro: string | null } | null>(null)
  const { pessoa } = alvo

  const enviar = async (): Promise<Resultado> => {
    if (!motivo) return { ok: false, erro: 'Escolha o motivo.' }
    if (motivo === 'outro' && !texto.trim()) return { ok: false, erro: 'Conte o que aconteceu.' }
    const r = await api().denunciar({ tipo: alvo.tipo, alvo: alvo.id, motivo, texto: texto.trim() })
    if (!r.ok) return r
    const bloqueio = bloqueia && pessoa ? await bloquear(pessoa) : null
    setEnviada({ erro: bloqueio?.ok === false ? bloqueio.erro : null })
    void aoEnviar()
    return r
  }
  if (enviada) {
    return (
      <Dialogo key="enviada" titulo="Denúncia enviada" confirmar="Fechar" cancelar={null} aoConfirmar={async () => ({ ok: true })} aoFechar={aoFechar}>
        <p>Uma pessoa da administração vai analisar. A decisão aparece aqui no Kymera, com o motivo.</p>
        <p>Quem você denunciou não fica sabendo que foi você.</p>
        {bloqueia && !enviada.erro && pessoa && <p>Você também bloqueou {pessoa.nome}.</p>}
        {enviada.erro && (
          <p className="erro" role="alert">
            Não deu para bloquear: {enviada.erro}
          </p>
        )}
      </Dialogo>
    )
  }
  return (
    <Dialogo titulo={TITULOS[alvo.tipo](alvo)} confirmar="Enviar denúncia" perigo fecharAoConfirmar={false} aoConfirmar={enviar} aoFechar={aoFechar}>
      <fieldset className="motivos">
        <legend>Qual é o problema?</legend>
        {MOTIVOS_DA_DENUNCIA.map((m) => (
          <label key={m}>
            <input type="radio" name="motivo" checked={motivo === m} onChange={() => setMotivo(m)} />
            {NOMES_DOS_MOTIVOS[m]}
          </label>
        ))}
      </fieldset>
      <label className="campo">
        {motivo === 'outro' ? 'Conte o que aconteceu' : 'Quer contar mais? (opcional)'}
        <textarea rows={3} maxLength={LETRAS_NA_DENUNCIA} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </label>
      {pessoa && !jaBloqueada && (
        <label className="marcar">
          <input type="checkbox" checked={bloqueia} onChange={(e) => setBloqueia(e.target.checked)} />
          Bloquear também {pessoa.nome}
        </label>
      )}
      <p className="dica">A administração do Kymera recebe {O_QUE_VAI[alvo.tipo]}.</p>
    </Dialogo>
  )
}

/** O que foi decidido, para quem denunciou ou para quem publicou. */
export function descreverDecisao({ papel, tipo, emAnalise, decisao, dias }: DenunciaNaTela): string {
  if (!decisao) return 'Em análise'
  if (emAnalise) return 'Em nova análise'
  if (decisao === 'manter') return papel === 'autor' ? 'A contestação foi aceita' : 'O conteúdo foi mantido'
  const removido = tipo === 'pessoa' ? 'A foto e a descrição foram removidas' : tipo === 'servidor' ? 'O servidor foi removido' : 'O conteúdo foi removido'
  if (decisao === 'remover') return removido
  const conta = papel === 'autor' ? 'sua conta' : 'a conta'
  const punicao = decisao === 'banir' ? `${conta} foi banida` : `${conta} foi suspensa por ${contar(dias ?? 0, 'dia', 'dias')}`
  // Punir o dono não apaga o servidor.
  return tipo === 'servidor' ? punicao[0]!.toUpperCase() + punicao.slice(1) : `${removido}, e ${punicao}`
}

interface PropsDasDenuncias {
  denuncias: DenunciaNaTela[]
  aoMudar: () => Promise<void>
  aoFechar: () => void
}

/** As denúncias da pessoa e as decisões sobre o que ela publicou. */
function DialogoDenuncias({ denuncias, aoMudar, aoFechar }: PropsDasDenuncias) {
  const [contestando, setContestando] = useState<DenunciaNaTela | null>(null)
  const [texto, setTexto] = useState('')
  if (contestando) {
    return (
      <Dialogo
        key="contestar"
        titulo="Contestar a decisão"
        confirmar="Enviar"
        fecharAoConfirmar={false}
        aoVoltar={() => setContestando(null)}
        aoConfirmar={async () => {
          if (!texto.trim()) return { ok: false, erro: 'Conte por que a decisão deve mudar.' }
          const r = await api().contestar(contestando.id, texto.trim())
          if (!r.ok) return r
          await aoMudar()
          setContestando(null)
          setTexto('')
          return r
        }}
        aoFechar={aoFechar}
      >
        <p>Uma pessoa da administração lê o que você escrever e analisa de novo. Só dá para contestar uma vez.</p>
        {contestando.papel === 'autor' && <p>O que foi removido não volta sozinho, mesmo que a decisão mude.</p>}
        <label className="campo">
          Por que a decisão deve mudar?
          <textarea autoFocus rows={4} maxLength={LETRAS_NA_DENUNCIA} value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
      </Dialogo>
    )
  }
  return (
    <Dialogo key="lista" titulo="Denúncias e decisões" confirmar="Fechar" cancelar={null} aoConfirmar={async () => ({ ok: true })} aoFechar={aoFechar}>
      {denuncias.length === 0 && <p>Você não fez nenhuma denúncia, e nada seu foi removido.</p>}
      <ul className="denuncias">
        {denuncias.map((d) => (
          <li key={d.id} className={d.nova ? 'nova' : undefined}>
            <strong>{descreverDecisao(d)}</strong>
            <p className="dica">
              {d.papel === 'autor' ? 'Publicado por você' : `Sua denúncia${d.nome ? ` sobre ${d.nome}` : ''}`} · {NOMES_DOS_TIPOS[d.tipo]} ·{' '}
              {NOMES_DOS_MOTIVOS[d.motivo]} · {new Date(d.quando).toLocaleDateString('pt-BR')}
            </p>
            {d.trecho && <blockquote>{d.trecho}</blockquote>}
            {d.explicacao && !d.emAnalise && <p>Motivo da decisão: {d.explicacao}</p>}
            {d.podeContestar && (
              <button type="button" className="secundario" onClick={() => setContestando(d)}>
                Contestar
              </button>
            )}
          </li>
        ))}
      </ul>
    </Dialogo>
  )
}

/** Os dois botões para um menu, uma tela ou um diálogo. Nada para quem não entrou na conta. */
export function OpcoesDeProtecao({ pessoa, aoEscolher }: { pessoa: PessoaNaTela; aoEscolher?: () => void }) {
  const protecao = useProtecao()
  if (!protecao) return null
  const bloqueada = protecao.bloqueadas.some((p) => p.id === pessoa.id)
  const escolher = (fazer: () => void) => () => {
    aoEscolher?.()
    fazer()
  }
  return (
    <>
      <button type="button" onClick={escolher(() => protecao.denunciar({ tipo: 'pessoa', id: pessoa.id, pessoa }))}>
        Denunciar
      </button>
      <button type="button" onClick={escolher(() => (bloqueada ? protecao.desbloquear(pessoa) : protecao.bloquear(pessoa)))}>
        {bloqueada ? 'Desbloquear' : 'Bloquear'}
      </button>
    </>
  )
}

/** Pessoas bloqueadas e denúncias, nas configurações. */
export function AjustesDeProtecao() {
  const protecao = useProtecao()
  if (!protecao) return null
  const { bloqueadas, denuncias, desbloquear, verDenuncias } = protecao
  return (
    <div className="ajustes-de-protecao">
      {bloqueadas.length === 0 ? (
        <p className="dica">Você não bloqueou ninguém. Para bloquear, abra as opções de uma pessoa.</p>
      ) : (
        <ul aria-label="Pessoas bloqueadas">
          {bloqueadas.map((p) => (
            <li key={p.id}>
              <Foto key={p.avatar} pessoa={p} />
              <strong>
                <NomeDaPessoa pessoa={p} />
              </strong>
              <button type="button" className="secundario" aria-label={`Desbloquear ${p.nome}`} onClick={() => desbloquear(p)}>
                Desbloquear
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="secundario" onClick={verDenuncias}>
        Denúncias e decisões{denuncias.length > 0 && ` (${denuncias.length})`}
      </button>
    </div>
  )
}
