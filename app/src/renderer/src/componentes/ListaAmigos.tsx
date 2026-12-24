import { Check, ChevronDown, Ellipsis, Gamepad2, Search, Smartphone, UserPlus, Users, WifiOff, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { AmigoNaTela, AmigosNaTela, ConversaNaTela, PessoaNaTela, Resultado } from '../../../compartilhado/api'
import { contar, iniciais, normalizar } from '../formato'
import { AdicionarAmigo } from './AdicionarAmigo'
import { Dialogo } from './Dialogo'
import { Menu } from './Menu'
import { PerfilDoAmigo } from './PerfilDoAmigo'
import { Vazio } from './Vazio'

const ESTADOS = { online: 'Online', ausente: 'Ausente', offline: 'Offline' } as const

interface Props {
  amigos: AmigosNaTela
  conversas: ConversaNaTela[]
  aoConversar: (amigo: string) => void
  aoFalhar: (erro: string) => void
}

/** Pedidos e amigos, na coluna da direita e no perfil. */
export function ListaAmigos({ amigos, conversas, aoConversar, aoFalhar }: Props) {
  const [busca, setBusca] = useState('')
  const [adicionando, setAdicionando] = useState(false)
  const [vendo, setVendo] = useState<string | null>(null)
  const [saindo, setSaindo] = useState<AmigoNaTela | null>(null)

  const termo = normalizar(busca.trim())
  const achados = amigos.amigos.filter((a) => normalizar(a.nome).includes(termo))
  // Quem está jogando vem primeiro, depois quem está online e quem está ausente.
  const peso = (a: AmigoNaTela) => (a.jogo ? 0 : a.estado === 'online' ? 1 : 2)
  const online = achados.filter((a) => a.estado !== 'offline').sort((a, b) => peso(a) - peso(b))
  const offline = achados.filter((a) => a.estado === 'offline')
  const ninguem = amigos.amigos.length + amigos.recebidos.length + amigos.enviados.length === 0

  const fazer = async (acao: Promise<Resultado>) => {
    const resultado = await acao
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  const visto = amigos.amigos.find((a) => a.id === vendo)
  const linha = (amigo: AmigoNaTela) => (
    <Amigo
      key={amigo.id}
      amigo={amigo}
      novas={conversas.find((c) => c.amigo === amigo.id)?.novas ?? 0}
      aoConversar={() => aoConversar(amigo.id)}
      aoVerPerfil={() => setVendo(amigo.id)}
      aoDesfazer={() => setSaindo(amigo)}
    />
  )

  return (
    <div className="lista-amigos">
      {amigos.situacao === 'sem-conexao' && (
        <p className="sem-conexao" role="status">
          <WifiOff aria-hidden size={18} />
          Sem conexão com o Kymera. Vamos tentar de novo em instantes.
        </p>
      )}
      {amigos.amigos.length > 0 && (
        <label className="busca">
          <Search aria-hidden size={18} />
          <input
            type="search"
            placeholder="Buscar amigos"
            aria-label="Buscar amigos"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
      )}
      {amigos.recebidos.length > 0 && (
        <Grupo nome="Pedidos" quantos={amigos.recebidos.length}>
          {amigos.recebidos.map((p) => (
            <Pedido key={p.id} pessoa={p} texto="Novo pedido">
              <button
                type="button"
                className="icone aceitar"
                aria-label={`Aceitar ${p.nome}`}
                title="Aceitar"
                onClick={() => void fazer(window.kymera.aceitarAmigo(p.id))}
              >
                <Check aria-hidden size={20} />
              </button>
              <button
                type="button"
                className="icone"
                aria-label={`Recusar ${p.nome}`}
                title="Recusar"
                onClick={() => void fazer(window.kymera.desfazerAmigo(p.id))}
              >
                <X aria-hidden size={20} />
              </button>
            </Pedido>
          ))}
        </Grupo>
      )}
      {online.length > 0 && (
        <Grupo nome="Online" quantos={online.length}>
          {online.map(linha)}
        </Grupo>
      )}
      {offline.length > 0 && (
        <details open={termo !== '' || online.length === 0}>
          <summary>
            Offline — {offline.length}
            <ChevronDown aria-hidden size={20} />
          </summary>
          <ul>{offline.map(linha)}</ul>
        </details>
      )}
      {amigos.amigos.length > 0 && achados.length === 0 && <p>Nenhum amigo com esse nome.</p>}
      {amigos.enviados.length > 0 && (
        <Grupo nome="Enviados" quantos={amigos.enviados.length}>
          {amigos.enviados.map((p) => (
            <Pedido key={p.id} pessoa={p} texto="Esperando resposta">
              <button
                type="button"
                className="icone"
                aria-label={`Cancelar pedido para ${p.nome}`}
                title="Cancelar pedido"
                onClick={() => void fazer(window.kymera.desfazerAmigo(p.id))}
              >
                <X aria-hidden size={20} />
              </button>
            </Pedido>
          ))}
        </Grupo>
      )}
      {ninguem && amigos.situacao === 'pronta' && (
        <Vazio icone={Users} titulo="Nenhum amigo ainda" texto="Troque códigos com alguém para começar.">
          <div className="acoes">
            <button type="button" className="principal" onClick={() => setAdicionando(true)}>
              <UserPlus aria-hidden size={18} />
              Adicionar amigo
            </button>
          </div>
        </Vazio>
      )}
      {adicionando && <AdicionarAmigo codigo={amigos.codigo} aoFechar={() => setAdicionando(false)} />}
      {visto && <PerfilDoAmigo amigo={visto} aoFechar={() => setVendo(null)} />}
      {saindo && (
        <Dialogo
          titulo={`Desfazer amizade com ${saindo.nome}?`}
          confirmar="Desfazer"
          perigo
          aoConfirmar={() => window.kymera.desfazerAmigo(saindo.id)}
          aoFechar={() => setSaindo(null)}
        >
          <p>
            Vocês deixam de ver a situação um do outro e as mensagens, sem nenhum aviso. Para não receber outro pedido
            dessa pessoa, troque também o seu código em Adicionar amigo.
          </p>
        </Dialogo>
      )}
    </div>
  )
}

function Grupo({ nome, quantos, children }: { nome: string; quantos: number; children: ReactNode }) {
  return (
    <section aria-label={nome}>
      <h3>
        {nome} — {quantos}
      </h3>
      <ul>{children}</ul>
    </section>
  )
}

export function Foto({ pessoa, estado }: { pessoa: PessoaNaTela; estado?: AmigoNaTela['estado'] }) {
  const [falhou, setFalhou] = useState(false)
  return (
    <span className="foto" aria-hidden>
      <span className="avatar">
        {pessoa.avatar && !falhou ? (
          <img src={pessoa.avatar} alt="" onError={() => setFalhou(true)} />
        ) : (
          iniciais(pessoa.nome)
        )}
      </span>
      {estado && <span className={`estado ${estado}`} />}
    </span>
  )
}

function Pedido({ pessoa, texto, children }: { pessoa: PessoaNaTela; texto: string; children: ReactNode }) {
  return (
    <li>
      <Foto key={pessoa.avatar} pessoa={pessoa} />
      <div>
        <strong title={pessoa.nome}>{pessoa.nome}</strong>
        <p>{texto}</p>
      </div>
      {children}
    </li>
  )
}

/** Quantas mensagens a pessoa ainda não leu. */
export function Novas({ quantas }: { quantas: number }) {
  if (quantas === 0) return null
  return (
    <span className="novas">
      <span aria-hidden>{quantas > 99 ? '99+' : quantas}</span>
      <span className="so-leitor">{contar(quantas, 'mensagem nova', 'mensagens novas')}</span>
    </span>
  )
}

/** O que o amigo faz agora: o jogo ou a situação. */
export const descreverAmigo = ({ jogo, estado }: AmigoNaTela) =>
  jogo ? `Jogando ${jogo.nome}${jogo.noCelular ? ' no celular' : ''}` : ESTADOS[estado]

interface PropsAmigo {
  amigo: AmigoNaTela
  novas: number
  aoConversar: () => void
  aoVerPerfil: () => void
  aoDesfazer: () => void
}

function Amigo({ amigo, novas, aoConversar, aoVerPerfil, aoDesfazer }: PropsAmigo) {
  const { nome, estado, jogo } = amigo
  return (
    <li className={estado}>
      <Foto key={amigo.avatar} pessoa={amigo} estado={estado} />
      <div>
        {/* A área do botão cobre a linha toda. */}
        <button type="button" className="abrir-conversa" title={`Conversar com ${nome}`} onClick={aoConversar}>
          <strong>{nome}</strong>
        </button>
        <p title={jogo?.nome}>
          {jogo && (jogo.noCelular ? <Smartphone aria-hidden size={16} /> : <Gamepad2 aria-hidden size={16} />)}
          {jogo && <span className="so-leitor">Jogando {jogo.noCelular && 'no celular '}</span>}
          <span>{jogo?.nome ?? ESTADOS[estado]}</span>
        </p>
      </div>
      <Novas quantas={novas} />
      {jogo?.capa && <CapaPequena key={jogo.capa} endereco={jogo.capa} />}
      <Menu nome={`Opções de ${nome}`} icone={<Ellipsis aria-hidden size={20} />}>
        <button type="button" onClick={aoVerPerfil}>
          Ver perfil
        </button>
        <button type="button" onClick={aoDesfazer}>
          Desfazer amizade
        </button>
      </Menu>
    </li>
  )
}

function CapaPequena({ endereco }: { endereco: string }) {
  const [falhou, setFalhou] = useState(false)
  if (falhou) return null
  return <img className="jogo-aberto" src={endereco} alt="" onError={() => setFalhou(true)} />
}
