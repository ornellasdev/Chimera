import { Trophy } from 'lucide-react'
import type { ReactNode } from 'react'
import { pecasNaTela, teclasDoAtalho, type EstadoDoOverlay, type Peca } from '../../../compartilhado/overlay'
import { Foto } from '../componentes/ListaAmigos'
import { NomeDaPessoa } from '../componentes/Verificado'
import { Medidas, Mensagem, Ondas, posicao, Progresso, VideoAoVivo } from './partes'
import { localidade, t } from '../../../compartilhado/idioma'

const FALANDO = 4
const MENSAGENS = 3

/** O que fica por cima do jogo com o painel fechado. Não recebe cliques. */
export function Fixo({ estado }: { estado: EstadoDoOverlay }) {
  const { cena, ajustes, desempenho, avisos, atalho } = estado
  const falando = cena.pessoas.filter((p) => p.falando).slice(0, FALANDO)
  const vendo = cena.pessoas.find((p) => p.vendo)
  const conteudo: Record<Peca, () => ReactNode> = {
    desempenho: () => <Medidas desempenho={desempenho} />,
    voz: () => falando.length > 0 && (
      <ul className="falando">
        {falando.map((p) => (
          <li key={p.id}>
            <Foto key={p.avatar} pessoa={p} />
            <strong>
              <NomeDaPessoa pessoa={p} />
            </strong>
            <Ondas />
          </li>
        ))}
      </ul>
    ),
    transmissao: () => vendo && (
      <>
        <VideoAoVivo key={vendo.id} pessoa={vendo.id} nome={vendo.nome} />
        <span className="ao-vivo">{t('AO VIVO')}</span>
      </>
    ),
    chat: () => (
      <ul className="mensagens-fixas">
        {cena.chat.mensagens.slice(-MENSAGENS).map((m) => (
          <Mensagem key={m.id} mensagem={m} oculta={ajustes.ocultarMensagens} />
        ))}
      </ul>
    ),
    conquistas: () => cena.jogo?.conquistas && (
      <>
        <Trophy aria-hidden size={18} />
        <Progresso {...cena.jogo.conquistas} />
      </>
    )
  }
  return (
    <div className="fixo">
      {pecasNaTela(estado).map((peca) => {
        const dentro = conteudo[peca]()
        return (
          dentro && (
            <section key={peca} className={`peca ${peca}`} style={{ ...posicao(ajustes.lugares[peca]), opacity: ajustes.opacidade }}>
              {dentro}
            </section>
          )
        )
      })}
      <div className="avisos" role="status">
        {avisos
          .filter((a) => a.recente)
          .map((a) => (
            <section key={a.id} className="cartao-do-jogo">
              <strong>{a.titulo}</strong>
              <p>{a.texto}</p>
              {a.acao && (
                <p className="dica">
                  {t('{atalho} para {acao}', { atalho: teclasDoAtalho(atalho).join(' + '), acao: a.acao.toLocaleLowerCase(localidade()) })}
                </p>
              )}
            </section>
          ))}
      </div>
    </div>
  )
}
