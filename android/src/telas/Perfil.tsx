import { ChevronRight, Clock, CloudUpload, Gamepad2, Gem, Pencil, Settings, Trophy, type LucideIcon } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import type { ContaNaTela, JogoDoRetro, JogoNaTela } from '@app/compartilhado/api'
import { vitrine, type ConquistaComJogo } from '@app/renderer/src/colecao'
import { BlocosDoPerfil } from '@app/renderer/src/componentes/BlocosDoPerfil'
import { BordaNivel } from '@app/renderer/src/componentes/BordaNivel'
import { NivelCarregando } from '@app/renderer/src/componentes/Carregando'
import { ListaVitrine } from '@app/renderer/src/componentes/Conquistas'
import { EditarPerfil } from '@app/renderer/src/componentes/EditarPerfil'
import { Arte } from '@app/renderer/src/componentes/Imagens'
import { ListaAtividade } from '@app/renderer/src/componentes/ListaAtividade'
import { SeloDoPlano } from '@app/renderer/src/componentes/Plano'
import { TituloDoPerfil } from '@app/renderer/src/componentes/Verificado'
import { Progresso } from '@app/renderer/src/componentes/Progresso'
import { iniciais } from '@app/renderer/src/formato'
import { contarConquistas, maisJogados } from '@app/renderer/src/jogos'
import { calcularNivel, coresDaFaixa, faixaDoNivel, raioInterno, REGRA_DO_NIVEL, type Nivel, type NivelDoPerfil, type NumerosDoPerfil } from '@app/renderer/src/nivel'
import { daConta, useGuardado } from '@app/renderer/src/useGuardado'
import { useAmigos } from '@app/renderer/src/useAmigos'
import { Fileira } from '../Cartao'
import { localidade, t } from '@app/compartilhado/idioma'

interface Props {
  conta: ContaNaTela
  nome: string
  jogos: JogoNaTela[]
  /** `null` até a primeira leitura terminar. */
  retro: JogoDoRetro[] | null
  colecao: ConquistaComJogo[]
  aoAbrir: (id: string) => void
  abrirConfiguracoes: () => void
  abrirConquistas: () => void
  abrirSaves: () => void
}

export function Perfil(props: Props) {
  const { conta, nome, jogos, retro, colecao, aoAbrir, abrirConfiguracoes, abrirConquistas, abrirSaves } = props
  const [editando, setEditando] = useState(false)
  const musica = useAmigos()?.musica.tocando
  // Até a 0.20.0, a arte escolhida ficava só neste aparelho. Ela vai para a conta quando a pessoa salvar o perfil.
  const [antigo, setAntigo] = useGuardado(daConta('perfil-fundo', conta.id))
  const fundo = conta.fundo ?? antigo
  const jogados = maisJogados(jogos)
  const nivel = conta.nivelPronto && retro ? calcularNivel(jogos, retro) : null
  const faixa = nivel && faixaDoNivel(nivel.numero)
  const capa = jogos.find((j) => j.id === fundo) ?? jogados[0]
  return (
    <div className="perfil">
      <header>
        {capa && <Arte key={capa.id} jogo={capa} />}
        <div className="botoes">
          <button type="button" className="icone" aria-label={t('Editar perfil')} onClick={() => setEditando(true)}>
            <Pencil aria-hidden size={20} />
          </button>
          <button type="button" className="icone" aria-label={t('Configurações')} onClick={abrirConfiguracoes}>
            <Settings aria-hidden size={22} />
          </button>
        </div>
        <span
          className="foto-perfil"
          style={faixa ? ({ ...coresDaFaixa(faixa), '--folga': 1 / raioInterno(faixa) } as CSSProperties) : undefined}
        >
          {faixa && <BordaNivel faixa={faixa} traco={1.6} />}
          <Foto key={conta.avatar} nome={nome} endereco={conta.avatar} />
        </span>
        <div className="nome-e-plano">
          <TituloDoPerfil nome={nome} selo={conta.verificacao} />
          <SeloDoPlano assinatura={conta.assinatura} />
        </div>
        {conta.descricao && <p className="descricao">{conta.descricao}</p>}
      </header>
      <BlocosDoPerfil jogos={jogos} musica={musica} />
      <MeusNumeros jogos={jogos} retro={retro ?? []} nivel={nivel} />
      <button type="button" className="ir-para-saves" onClick={abrirSaves}>
        <CloudUpload aria-hidden size={22} strokeWidth={1.75} />
        {t('Saves na nuvem')}
        <ChevronRight aria-hidden size={20} />
      </button>
      <button type="button" className="ir-para-saves" onClick={abrirConquistas}>
        <Trophy aria-hidden size={22} strokeWidth={1.75} />
        {t('Conquistas e RetroAchievements')}
        <ChevronRight aria-hidden size={20} />
      </button>
      {conta.jogosPrivados && (
        <p className="nota">
          {t('A Steam não mostrou os jogos da sua conta. Na Steam, abra Editar perfil, Privacidade, e deixe “Detalhes dos jogos” como Público. Depois, toque em Atualizar na biblioteca.')}
        </p>
      )}
      {colecao.length > 0 && (
        <section className="secao">
          <header>
            <h2>{t('Vitrine de conquistas')}</h2>
            <button type="button" className="mais" onClick={abrirConquistas}>
              {t('Ver todas')}
            </button>
          </header>
          <ListaVitrine conquistas={vitrine(colecao).slice(0, 3)} aoAbrir={aoAbrir} />
        </section>
      )}
      <Fileira titulo={t('Mais jogados')} jogos={jogados} aoAbrir={aoAbrir} />
      {(jogados.length > 0 || colecao.length > 0) && (
        <section className="secao">
          <h2>{t('Atividade')}</h2>
          <ListaAtividade jogos={jogos} colecao={colecao} aoAbrir={aoAbrir} />
        </section>
      )}
      {editando && (
        <EditarPerfil
          conta={{ ...conta, nome }}
          jogos={jogados}
          fundo={fundo}
          aoSalvar={() => setAntigo(null)}
          aoFechar={() => setEditando(false)}
        />
      )}
    </div>
  )
}

export function Foto({ nome, endereco }: { nome: string; endereco: string | null }) {
  const [falhou, setFalhou] = useState(false)
  return (
    <span className="foto" aria-hidden>
      {endereco && !falhou ? <img src={endereco} alt="" onError={() => setFalhou(true)} /> : iniciais(nome)}
    </span>
  )
}

/** Os números da própria pessoa. Sem o nível, as conquistas ainda estão sendo contadas. */
function MeusNumeros({ jogos, retro, nivel }: { jogos: JogoNaTela[]; retro: JogoDoRetro[]; nivel: Nivel | null }) {
  const contagem = contarConquistas(jogos, retro)
  return (
    <Numeros
      nivel={nivel}
      horas={Math.floor(jogos.reduce((soma, j) => soma + j.segundosJogados, 0) / 3600)}
      jogos={jogos.length}
      conquistas={nivel && contagem.feitas}
      platinas={nivel && contagem.platinas}
    />
  )
}

/** Cada número é `null` enquanto é contado e falta quando um amigo o esconde. */
export function Numeros({ nivel, horas, jogos, conquistas, platinas }: NumerosDoPerfil) {
  const numeros: [LucideIcon, number | null | undefined, string][] = [
    [Clock, horas, horas === 1 ? t('Hora') : t('Horas')],
    [Gamepad2, jogos, jogos === 1 ? t('Jogo') : t('Jogos')],
    [Trophy, conquistas, conquistas === 1 ? t('Conquista') : t('Conquistas')],
    [Gem, platinas, platinas === 1 ? t('Platina') : t('Platinas')]
  ]
  return (
    <ul className="numeros">
      {nivel ? <CartaoNivel nivel={nivel} /> : nivel === null && <NivelCarregando />}
      {numeros.filter(([, valor]) => valor !== undefined).map(([Icone, valor, texto]) => (
        <li key={texto}>
          <Icone aria-hidden size={22} strokeWidth={1.75} />
          <strong>{valor?.toLocaleString(localidade()) ?? '…'}</strong>
          <span>{texto}</span>
        </li>
      ))}
    </ul>
  )
}

/** Um amigo pode não mostrar o progresso. */
function CartaoNivel({ nivel: { numero, feito, meta } }: { nivel: NivelDoPerfil }) {
  const faixa = faixaDoNivel(numero)
  return (
    <li className="nivel" style={coresDaFaixa(faixa)}>
      <span className="selo-nivel" aria-hidden>
        <BordaNivel faixa={faixa} traco={4} />
        <b className={numero > 99 ? 'longo' : undefined}>{numero}</b>
      </span>
      <div>
        <p>
          <strong>{t('Nível {numero}', { numero })}</strong>
          {feito !== undefined && meta !== undefined && (
            <span>
              {t('{feito} / {meta} XP', { feito: feito.toLocaleString(localidade()), meta: meta.toLocaleString(localidade()) })}
            </span>
          )}
        </p>
        {feito !== undefined && meta !== undefined && <Progresso feitas={feito} total={meta} />}
        <details>
          <summary>{t('Como subir de nível')}</summary>
          <p>{REGRA_DO_NIVEL}</p>
        </details>
      </div>
    </li>
  )
}
