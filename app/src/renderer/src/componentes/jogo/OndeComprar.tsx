import { Bell, BellRing, ExternalLink, Gamepad2, Monitor, ShoppingBag } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { siPlaystation, siSteam } from 'simple-icons'
import type { LugarFora, PaginaNaTela, PrecoNaTela, Resultado } from '../../../../compartilhado/api'
import { formatarPreco, lerPreco } from '../../formato'
import { compararOfertas } from '../../ofertas'
import { useAlertas, type EstadoDaPagina } from '../../usePagina'
import { Dialogo } from '../Dialogo'

const NO_RESUMO = 2
const CONSOLES = [
  { tipo: 'xbox', loja: 'Xbox Store', plataforma: 'Xbox' },
  { tipo: 'playstation', loja: 'PlayStation Store', plataforma: 'PS4 / PS5' }
] as const

interface Props {
  estado: EstadoDaPagina & { pagina: PaginaNaTela }
  abrirFora: (lugar: LugarFora) => void
}

export function IconeDaOferta({ loja, size = 24 }: { loja: string; size?: number }) {
  const desenho = loja === 'Steam' ? siSteam : loja === 'PlayStation Store' ? siPlaystation : null
  if (!desenho) return loja === 'Xbox Store' ? <Gamepad2 aria-hidden size={size} /> : <Monitor aria-hidden size={size} />
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d={desenho.path} />
    </svg>
  )
}

function Preco({ preco: { centavos, cheio, desconto }, moeda }: { preco: PrecoNaTela; moeda?: string }) {
  return (
    <span className="preco">
      {desconto > 0 && (
        <>
          <span className="desconto">-{desconto}%</span>
          <s>
            <span className="so-leitor">Antes: </span>
            {formatarPreco(cheio, moeda)}
          </s>
        </>
      )}
      <strong>{centavos === 0 ? 'Grátis' : formatarPreco(centavos, moeda)}</strong>
    </span>
  )
}

const precoSemOferta = ({ gratis }: PaginaNaTela) => (gratis ? 'Grátis' : 'Sem preço no Brasil')

/** O quadro da visão geral, com as lojas mais baratas. */
export function ResumoDosPrecos({ estado, abrirFora, verMais }: Props & { verMais: ReactNode }) {
  const { pagina } = estado
  const ofertas = compararOfertas(pagina, estado.ofertas ?? [])
  return (
    <section className="quadro-do-jogo">
      <header>
        <h2>
          <ShoppingBag aria-hidden size={22} />
          Onde comprar
        </h2>
        {verMais}
      </header>
      <p className="nota">Brasil · Lojas oficiais e autorizadas</p>
      <ul className="lojas-do-jogo">
        {ofertas.slice(0, NO_RESUMO).map((o) => (
          <li key={o.loja}>
            <button type="button" className={o.melhor ? 'melhor' : undefined} onClick={() => abrirFora(o.lugar)}>
              <IconeDaOferta loja={o.loja} />
              <span>
                <strong>{o.loja}</strong>
                {o.plataforma}
              </span>
              {o.melhor && <span className="selo">Melhor preço</span>}
              <Preco preco={o.preco} moeda={o.moeda} />
              <ExternalLink aria-hidden size={18} />
            </button>
          </li>
        ))}
        {ofertas.length === 0 && (
          <li>
            <button type="button" onClick={() => abrirFora({ tipo: 'steam', appId: pagina.appId })}>
              <IconeDaOferta loja="Steam" />
              <span>
                <strong>Steam</strong>
                PC
              </span>
              <span className="preco">
                <strong>{precoSemOferta(pagina)}</strong>
              </span>
              <ExternalLink aria-hidden size={18} />
            </button>
          </li>
        )}
        {CONSOLES.map(({ tipo, loja, plataforma }) => (
          <li key={tipo}>
            <button type="button" onClick={() => abrirFora({ tipo, nome: pagina.nome })}>
              <IconeDaOferta loja={loja} />
              <span>
                <strong>{plataforma}</strong>
                {loja}
              </span>
              <span className="preco sem-preco">Veja na loja</span>
              <ExternalLink aria-hidden size={18} />
            </button>
          </li>
        ))}
      </ul>
      <footer>
        <BotaoDoAlerta pagina={pagina} />
      </footer>
    </section>
  )
}

export function OndeComprar({ estado, abrirFora }: Props) {
  const { pagina, ofertas: outras, erroDasOfertas, tentar } = estado
  const ofertas = compararOfertas(pagina, outras ?? [])
  const linha = (loja: string, plataforma: string, preco: ReactNode, lugar: LugarFora, botao: string, melhor = false) => (
    <li key={loja + plataforma} className={melhor ? 'melhor' : undefined}>
      <span className="loja">
        <IconeDaOferta loja={loja} size={28} />
        <strong>{loja}</strong>
        {melhor && <span className="selo">Melhor preço</span>}
      </span>
      <span className="plataforma">{plataforma}</span>
      {preco}
      <button
        type="button"
        className={melhor ? 'principal' : 'secundario'}
        aria-label={`${botao}: ${loja}`}
        onClick={() => abrirFora(lugar)}
      >
        {botao}
        <ExternalLink aria-hidden size={16} />
      </button>
    </li>
  )
  return (
    <>
      <header className="titulo-da-aba">
        <h2>Comparar preços</h2>
        <p>Brasil, em reais</p>
        <BotaoDoAlerta pagina={pagina} />
      </header>
      <ul className="tabela-de-lojas">
        {ofertas.map((o) =>
          linha(o.loja, o.plataforma, <Preco preco={o.preco} moeda={o.moeda} />, o.lugar, 'Ver oferta', o.melhor)
        )}
        {!pagina.edicoes[0] &&
          linha(
            'Steam',
            'PC',
            <span className="preco">
              <strong>{precoSemOferta(pagina)}</strong>
            </span>,
            { tipo: 'steam', appId: pagina.appId },
            'Ver na loja'
          )}
        {CONSOLES.map(({ tipo, loja, plataforma }) =>
          linha(
            loja,
            plataforma,
            <span className="preco sem-preco">Veja o preço na loja</span>,
            { tipo, nome: pagina.nome },
            'Procurar'
          )
        )}
      </ul>
      {erroDasOfertas ? (
        <div className="nota" role="alert">
          <p>Os preços das outras lojas não chegaram. {erroDasOfertas}</p>
          <button type="button" className="secundario mostrar" onClick={tentar}>
            Tentar de novo
          </button>
        </div>
      ) : outras === undefined ? (
        <p className="nota" role="status">
          Buscando os preços das outras lojas…
        </p>
      ) : outras === null ? (
        <p className="nota">O preço mostrado é o da Steam. A comparação com outras lojas de PC ainda não está ligada.</p>
      ) : (
        <p className="nota">
          O menor preço em lojas oficiais de PC vem do{' '}
          <button type="button" className="elo" onClick={() => abrirFora({ tipo: 'ggdeals' })}>
            GG.deals
          </button>
          , que mostra em qual loja ele está.
        </p>
      )}
      <p className="nota">
        O Xbox e a PlayStation não informam os preços a outros aplicativos. O botão procura o jogo na loja, que
        pode não ter este.
      </p>
      {pagina.edicoes.length > 1 && (
        <section className="secao larga">
          <h2>Edições na Steam</h2>
          <ul className="tabela-de-lojas edicoes">
            {pagina.edicoes.map((e) => (
              <li key={e.nome}>
                <span className="loja">
                  <strong>{e.nome}</strong>
                </span>
                <span className="plataforma">
                  {e.ate && `Desconto até ${new Date(e.ate).toLocaleDateString('pt-BR')}`}
                </span>
                <Preco preco={e.preco} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function BotaoDoAlerta({ pagina }: { pagina: PaginaNaTela }) {
  const [aberto, setAberto] = useState(false)
  const alerta = useAlertas().alertas?.find((a) => a.appId === pagina.appId)
  if (pagina.edicoes.length === 0 && !alerta) return null
  const Icone = alerta ? BellRing : Bell
  return (
    <>
      <button type="button" className="secundario criar-alerta" onClick={() => setAberto(true)}>
        <Icone aria-hidden size={18} />
        {alerta ? `Alerta em ${formatarPreco(alerta.centavos)}` : 'Criar alerta'}
      </button>
      {aberto && <DialogoDoAlerta pagina={pagina} atual={alerta?.centavos ?? null} aoFechar={() => setAberto(false)} />}
    </>
  )
}

function DialogoDoAlerta({ pagina, atual, aoFechar }: { pagina: PaginaNaTela; atual: number | null; aoFechar: () => void }) {
  const { atualizar } = useAlertas()
  const [valor, setValor] = useState(atual === null ? '' : (atual / 100).toFixed(2).replace('.', ','))
  const [apagando, setApagando] = useState(false)
  const [falha, setFalha] = useState<string | null>(null)
  const agora = pagina.edicoes[0]?.preco.centavos
  const mudar = async (pedido: Promise<Resultado>) => {
    const resultado = await pedido
    if (resultado.ok) await atualizar()
    return resultado
  }
  const criar = async (): Promise<Resultado> => {
    const centavos = lerPreco(valor)
    if (!centavos) return { ok: false, erro: 'Escreva um preço, como 89,90.' }
    if (agora !== undefined && centavos >= agora) return { ok: false, erro: 'Escolha um preço menor que o de agora.' }
    return mudar(window.kymera.pagina.criarAlerta(pagina.appId, centavos))
  }
  return (
    <Dialogo
      titulo={`Alerta de preço de ${pagina.nome}`}
      confirmar={atual === null ? 'Criar alerta' : 'Salvar'}
      ocupado={apagando}
      aoConfirmar={criar}
      aoFechar={aoFechar}
    >
      <label className="campo">
        Avisar quando custar até
        <input
          inputMode="decimal"
          autoFocus
          required
          maxLength={12}
          placeholder="R$ 0,00"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
        />
      </label>
      {agora !== undefined && <p>Agora custa {formatarPreco(agora)} na Steam.</p>}
      <p className="dica">
        O Kymera confere o preço da Steam enquanto está aberto. O aviso aparece dentro dele, no computador e no
        celular.
      </p>
      {atual !== null && (
        <button
          type="button"
          className="secundario"
          disabled={apagando}
          onClick={async () => {
            setApagando(true)
            const resultado = await mudar(window.kymera.pagina.apagarAlerta(pagina.appId))
            if (resultado.ok) return aoFechar()
            setApagando(false)
            setFalha(resultado.erro)
          }}
        >
          Apagar alerta
        </button>
      )}
      {falha && (
        <p className="erro" role="alert">
          {falha}
        </p>
      )}
    </Dialogo>
  )
}
