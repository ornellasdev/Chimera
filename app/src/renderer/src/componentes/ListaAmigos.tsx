import { Check, ChevronDown, Ellipsis, Gamepad2, Search, Smartphone, UserPlus, Users, WifiOff, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { AmigoNaTela, AmigosNaTela, ConversaNaTela, PessoaNaTela, Resultado, SituacaoNaTela } from '../../../compartilhado/api'
import { contar, iniciais, normalizar } from '../formato'
import { useGatilho } from '../miniPerfil'
import { AdicionarAmigo } from './AdicionarAmigo'
import { Menu } from './Menu'
import { MenuDoAmigo } from './MenuDoAmigo'
import { MusicaDoSpotify } from './MusicaDoSpotify'
import { OpcoesDeProtecao } from './Protecao'
import { Vazio } from './Vazio'
import { NomeDaPessoa } from './Verificado'
import { t } from '../../../compartilhado/idioma'

export const ESTADOS = { online: 'Online', ausente: t('Ausente'), offline: 'Offline' } as const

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
  const linha = (amigo: AmigoNaTela) => (
    <Amigo
      key={amigo.id}
      amigo={amigo}
      novas={conversas.find((c) => c.amigo === amigo.id)?.novas ?? 0}
      aoConversar={() => aoConversar(amigo.id)}
    />
  )

  return (
    <div className="lista-amigos">
      {amigos.situacao === 'sem-conexao' && (
        <p className="sem-conexao" role="status">
          <WifiOff aria-hidden size={18} />
          {t('Sem conexão com o Kymera. Vamos tentar de novo em instantes.')}
        </p>
      )}
      {amigos.amigos.length > 0 && (
        <label className="busca">
          <Search aria-hidden size={18} />
          <input
            type="search"
            placeholder={t('Buscar amigos')}
            aria-label={t('Buscar amigos')}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
      )}
      {amigos.recebidos.length > 0 && (
        <Grupo nome={t('Pedidos')} quantos={amigos.recebidos.length}>
          {amigos.recebidos.map((p) => (
            <Pedido key={p.id} pessoa={p} texto={t('Novo pedido')}>
              <button
                type="button"
                className="icone aceitar"
                aria-label={t('Aceitar {nome}', { nome: p.nome })}
                title={t('Aceitar')}
                onClick={() => void fazer(window.kymera.aceitarAmigo(p.id))}
              >
                <Check aria-hidden size={20} />
              </button>
              <button
                type="button"
                className="icone"
                aria-label={t('Recusar {nome}', { nome: p.nome })}
                title={t('Recusar')}
                onClick={() => void fazer(window.kymera.desfazerAmigo(p.id))}
              >
                <X aria-hidden size={20} />
              </button>
              <Menu nome={t('Opções de {nome}', { nome: p.nome })} icone={<Ellipsis aria-hidden size={20} />}>
                <OpcoesDeProtecao pessoa={p} />
              </Menu>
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
            {t('Offline — {quantos}', { quantos: offline.length })}
            <ChevronDown aria-hidden size={20} />
          </summary>
          <ul>{offline.map(linha)}</ul>
        </details>
      )}
      {amigos.amigos.length > 0 && achados.length === 0 && <p>{t('Nenhum amigo com esse nome.')}</p>}
      {amigos.enviados.length > 0 && (
        <Grupo nome={t('Enviados')} quantos={amigos.enviados.length}>
          {amigos.enviados.map((p) => (
            <Pedido key={p.id} pessoa={p} texto={t('Esperando resposta')}>
              <button
                type="button"
                className="icone"
                aria-label={t('Cancelar pedido para {nome}', { nome: p.nome })}
                title={t('Cancelar pedido')}
                onClick={() => void fazer(window.kymera.desfazerAmigo(p.id))}
              >
                <X aria-hidden size={20} />
              </button>
            </Pedido>
          ))}
        </Grupo>
      )}
      {ninguem && amigos.situacao === 'pronta' && (
        <Vazio icone={Users} titulo={t('Nenhum amigo ainda')} texto={t('Troque códigos com alguém para começar.')}>
          <div className="acoes">
            <button type="button" className="principal" onClick={() => setAdicionando(true)}>
              <UserPlus aria-hidden size={18} />
              {t('Adicionar amigo')}
            </button>
          </div>
        </Vazio>
      )}
      {adicionando && <AdicionarAmigo codigo={amigos.codigo} aoFechar={() => setAdicionando(false)} />}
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
    <span className="foto" aria-hidden {...useGatilho(pessoa)}>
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
        <strong title={pessoa.nome}>
          <NomeDaPessoa pessoa={pessoa} />
        </strong>
        <p>{texto}</p>
      </div>
      {children}
    </li>
  )
}

/** Quantas mensagens a pessoa ainda não leu, junto com os pedidos de amizade que esperam por ela. */
export function Novas({ quantas, pedidos = 0 }: { quantas: number; pedidos?: number }) {
  const total = quantas + pedidos
  if (total === 0) return null
  return (
    <span className="novas">
      <span aria-hidden>{total > 99 ? '99+' : total}</span>
      {quantas > 0 && <span className="so-leitor">{contar(quantas, t('mensagem nova'), t('mensagens novas'))}</span>}
      {pedidos > 0 && <span className="so-leitor"> {contar(pedidos, t('pedido de amizade'), t('pedidos de amizade'))}</span>}
    </span>
  )
}

/** O que o amigo faz agora: o jogo ou a situação. */
export const descreverAmigo = ({ jogo, estado }: SituacaoNaTela) =>
  jogo ? t('Jogando {nome}{valor}', { nome: jogo.nome, valor: jogo.noCelular ? t(' no celular') : '' }) : ESTADOS[estado]

function Amigo({ amigo, novas, aoConversar }: { amigo: AmigoNaTela; novas: number; aoConversar: () => void }) {
  const { nome, estado, jogo, musica } = amigo
  const gatilho = useGatilho(amigo)
  return (
    <li className={estado}>
      <Foto key={amigo.avatar} pessoa={amigo} estado={estado} />
      <div>
        {/* A área do botão cobre a linha toda. */}
        <button type="button" className="abrir-conversa" title={t('Conversar com {nome}', { nome })} {...gatilho} onClick={aoConversar}>
          <strong>
            <NomeDaPessoa pessoa={amigo} />
          </strong>
        </button>
        <p title={jogo?.nome}>
          {jogo && (jogo.noCelular ? <Smartphone aria-hidden size={16} /> : <Gamepad2 aria-hidden size={16} />)}
          {jogo && <span className="so-leitor">{t('Jogando')} {jogo.noCelular && t('no celular ')}</span>}
          <span>{jogo?.nome ?? ESTADOS[estado]}</span>
        </p>
        {musica && <MusicaDoSpotify musica={musica} />}
      </div>
      <Novas quantas={novas} />
      {jogo?.capa && <CapaPequena key={jogo.capa} endereco={jogo.capa} />}
      <MenuDoAmigo amigo={amigo} aoConversar={aoConversar} naLinha />
    </li>
  )
}

export function CapaPequena({ endereco }: { endereco: string }) {
  const [falhou, setFalhou] = useState(false)
  if (falhou) return null
  return <img className="jogo-aberto" src={endereco} alt="" onError={() => setFalhou(true)} />
}
