import { Gamepad2, LockKeyhole, Plus, Search, SlidersHorizontal, Users } from 'lucide-react'
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import type { JogoDaPartida, PartilhaNaTela, PessoaNaTela, QuemVeOsJogos, ResultadoCom } from '../../../compartilhado/api'
import { contar, matiz, normalizar } from '../formato'
import { usePartidas } from '../usePartidas'
import { Dialogo } from './Dialogo'
import { acharJogo, ArteDoJogo, EscolherPessoas } from './Partidas'
import { Vazio } from './Vazio'

const PESSOAS_MAXIMO = 15
const JOGOS_POR_VEZ = 24

const acoes = () => window.kymera.partidas

const OPCOES: { com: QuemVeOsJogos | null; nome: string; texto: string }[] = [
  { com: null, nome: 'Ninguém', texto: 'A sua lista não sai deste aparelho.' },
  { com: 'amigos', nome: 'Meus amigos', texto: 'Só quem você aceitou como amigo.' },
  { com: 'servidores', nome: 'Amigos e pessoas dos meus servidores', texto: 'Também quem está em um servidor com você.' }
]

/** Quem vê os jogos em comum com a pessoa, e quais ficam de fora. */
export function DialogoPartilha({ partilha, aoSalvar, aoFechar }: { partilha: PartilhaNaTela; aoSalvar: () => void; aoFechar: () => void }) {
  const [com, setCom] = useState(partilha.com)
  const [ocultos, setOcultos] = useState(() => new Set(partilha.jogos.filter((j) => j.oculto).map((j) => j.nome)))
  const [busca, setBusca] = useState('')
  const termo = normalizar(busca.trim())
  const marcar = (nome: string, mostrar: boolean) => {
    const novos = new Set(ocultos)
    if (mostrar) novos.delete(nome)
    else novos.add(nome)
    setOcultos(novos)
  }
  return (
    <Dialogo
      titulo="Compartilhar os meus jogos"
      confirmar="Salvar"
      aoConfirmar={async () => {
        const resultado = await acoes().compartilhar(com, [...ocultos])
        if (resultado.ok) aoSalvar()
        return resultado
      }}
      aoFechar={aoFechar}
    >
      <p>Cada pessoa vê só os jogos que vocês dois têm e escolheram compartilhar. Os que só você tem, ninguém vê.</p>
      <fieldset className="lista-de-escolha partilha">
        <legend>Quem pode ver</legend>
        {OPCOES.map((o) => (
          <label key={o.nome}>
            <input type="radio" name="com" checked={com === o.com} onChange={() => setCom(o.com)} />
            <span>
              {o.nome}
              <small>{o.texto}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {com !== null && partilha.jogos.length > 0 && (
        <fieldset className="jogos-da-partilha">
          <legend>
            Jogos <small>{contar(partilha.jogos.length - ocultos.size, 'compartilhado', 'compartilhados')}</small>
          </legend>
          <label className="busca">
            <Search aria-hidden size={16} />
            <input type="search" placeholder="Buscar" aria-label="Buscar nos jogos compartilhados" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </label>
          <ul>
            {partilha.jogos
              .filter((j) => normalizar(j.nome).includes(termo))
              .map(({ nome }) => (
                <li key={nome}>
                  <label>
                    <input type="checkbox" checked={!ocultos.has(nome)} onChange={(e) => marcar(nome, e.target.checked)} />
                    {nome}
                  </label>
                </li>
              ))}
          </ul>
        </fieldset>
      )}
      {com === null && partilha.com !== null && <p>A lista que está no servidor do Kymera é apagada agora.</p>}
    </Dialogo>
  )
}

function CapaDoJogo({ jogo }: { jogo: JogoDaPartida }) {
  const [falhou, setFalhou] = useState(false)
  return (
    <span className="capa" style={{ '--matiz': matiz(jogo.nome) } as CSSProperties} aria-hidden>
      {jogo.capa && !falhou ? <img src={jogo.capa} alt="" loading="lazy" onError={() => setFalhou(true)} /> : <span>{jogo.nome}</span>}
    </span>
  )
}

interface Props {
  /** Com quem dá para comparar, sem a própria pessoa. É `null` enquanto a lista não chega. */
  pessoas: PessoaNaTela[] | null
  /** Quem já começa escolhido. */
  iniciais?: string[]
  /** Ids dos amigos, que são quem dá para convidar. */
  amigos: string[]
  /** Canal de texto que já vem escolhido ao criar uma partida. */
  canal?: number
  /** O celular põe o título na própria barra. */
  semTitulo?: boolean
}

/** Os jogos que a pessoa e quem ela escolher têm, para combinar uma partida. */
export function JogosEmComum({ pessoas, iniciais, amigos, canal, semTitulo }: Props) {
  const { jogos: meus, criar } = usePartidas()
  const [partilha, setPartilha] = useState<ResultadoCom<{ partilha: PartilhaNaTela }> | null>(null)
  const [mudando, setMudando] = useState(false)
  const [escolhidas, setEscolhidas] = useState<string[]>(iniciais ?? [])
  const [achados, setAchados] = useState<{ para: string; resultado: ResultadoCom<{ faltam: string[]; jogos: JogoDaPartida[] }> } | null>(null)
  const [limite, setLimite] = useState(JOGOS_POR_VEZ)
  /** Muda quando a pessoa salva a escolha, para a comparação ser refeita. */
  const [vez, setVez] = useState(0)

  const buscarPartilha = () => void acoes().verPartilha().then(setPartilha)
  useEffect(buscarPartilha, [])
  const com = partilha?.ok ? partilha.partilha.com : null
  // Quem saiu do servidor ou deixou de ser amigo sai da comparação.
  const quem = escolhidas.filter((id) => pessoas?.some((p) => p.id === id))
  const para = com && quem.length > 0 ? `${vez} ${[...quem].sort().join(' ')}` : ''
  useEffect(() => {
    if (!para) return
    let atual = true
    setLimite(JOGOS_POR_VEZ)
    void acoes()
      .emComum(quem)
      .then((resultado) => atual && setAchados({ para, resultado }))
    return () => {
      atual = false
    }
  }, [para])

  const resultado = achados?.para === para ? achados.resultado : null
  const faltam = resultado?.ok ? resultado.faltam : []
  const nome = (id: string) => pessoas?.find((p) => p.id === id)?.nome ?? 'Alguém'
  /** Primeiro os que a própria pessoa mais jogou. */
  const jogos = useMemo(() => {
    if (!resultado?.ok) return []
    return resultado.jogos
      .map((j) => ({ jogo: j, tempo: acharJogo(meus, j)?.segundosJogados ?? 0 }))
      .sort((a, b) => b.tempo - a.tempo)
      .map(({ jogo }) => jogo)
  }, [resultado, meus])
  const [primeiro, ...outros] = jogos
  const todos = quem.length - faltam.length + 1
  const criarCom = (jogo: JogoDaPartida) => criar({ jogo: jogo.nome, amigos: quem.filter((id) => amigos.includes(id)), canal })

  return (
    <div className="jogos-em-comum">
      <header>
        <div>
          {!semTitulo && <h1>Jogos em comum</h1>}
          <p>Só aparecem jogos que todos escolheram compartilhar.</p>
        </div>
        {partilha?.ok && com && (
          <button type="button" className="secundario" onClick={() => setMudando(true)}>
            <SlidersHorizontal aria-hidden size={18} />
            O que compartilho
          </button>
        )}
      </header>
      {!partilha && <p role="status">Abrindo…</p>}
      {partilha && !partilha.ok && <p role="alert">{partilha.erro}</p>}
      {partilha?.ok && !com && (
        <Vazio
          icone={LockKeyhole}
          titulo="Você ainda não compartilha os seus jogos"
          texto="Para comparar, cada um escolhe compartilhar. Você decide com quem, tira os jogos que quiser e pode parar a qualquer momento."
        >
          <div className="acoes">
            <button type="button" className="principal" onClick={() => setMudando(true)}>
              Escolher o que compartilhar
            </button>
          </div>
        </Vazio>
      )}
      {com && !pessoas && <p role="status">Buscando as pessoas…</p>}
      {com && pessoas?.length === 0 && <Vazio icone={Users} titulo="Ninguém para comparar ainda" texto="Quando houver mais gente aqui, dá para ver os jogos que vocês têm em comum." />}
      {com && pessoas && pessoas.length > 0 && (
        <>
          <EscolherPessoas
            nome="Comparar com mais alguém"
            opcoes={pessoas}
            escolhidas={quem}
            aoMudar={(ids) => setEscolhidas(ids.slice(0, PESSOAS_MAXIMO))}
          />
          {quem.length === 0 && <Vazio icone={Users} titulo="Com quem você quer jogar?" texto="Escolha uma pessoa ou mais no botão acima." />}
          {quem.length > 0 && !resultado && <p role="status">Comparando…</p>}
          {resultado && !resultado.ok && <p role="alert">{resultado.erro}</p>}
          {faltam.length > 0 && (
            <p className="dica">
              {faltam.map(nome).join(', ')} {faltam.length === 1 ? 'ainda não compartilha' : 'ainda não compartilham'} os jogos com você e{' '}
              {faltam.length === 1 ? 'ficou' : 'ficaram'} de fora.
            </p>
          )}
          {resultado?.ok && todos > 1 && jogos.length === 0 && (
            <Vazio icone={Gamepad2} titulo="Nenhum jogo em comum" texto="Tente com menos pessoas." />
          )}
          {primeiro && (
            <section className="principal-em-comum" aria-label={primeiro.nome}>
              <ArteDoJogo key={primeiro.nome} jogo={primeiro}>
                <div>
                  <h2>{primeiro.nome}</h2>
                  <p>
                    <Users aria-hidden size={18} />
                    {todos} de {todos} possuem
                  </p>
                  <button type="button" className="principal" onClick={() => criarCom(primeiro)}>
                    <Plus aria-hidden size={18} />
                    Criar partida
                  </button>
                </div>
              </ArteDoJogo>
            </section>
          )}
          {outros.length > 0 && (
            <>
              <h2>Outros jogos em comum</h2>
              <ul className="capas-em-comum">
                {outros.slice(0, limite).map((j) => (
                  <li key={j.nome}>
                    <button type="button" aria-label={`Criar partida de ${j.nome}`} title={j.nome} onClick={() => criarCom(j)}>
                      <CapaDoJogo jogo={j} />
                    </button>
                  </li>
                ))}
              </ul>
              {outros.length > limite && (
                <button type="button" className="secundario" onClick={() => setLimite(limite + JOGOS_POR_VEZ)}>
                  Mostrar mais {Math.min(JOGOS_POR_VEZ, outros.length - limite)}
                </button>
              )}
            </>
          )}
        </>
      )}
      {mudando && partilha?.ok && (
        <DialogoPartilha
          partilha={partilha.partilha}
          aoSalvar={() => {
            buscarPartilha()
            setVez((v) => v + 1)
          }}
          aoFechar={() => setMudando(false)}
        />
      )}
    </div>
  )
}
