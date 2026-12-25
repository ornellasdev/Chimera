import { BellRing } from 'lucide-react'
import type { JogoNaTela } from '@app/compartilhado/api'
import { SeloAlpha } from '@app/renderer/src/componentes/Alpha'
import type { JogoDeFora } from '@app/renderer/src/componentes/jogo/ForaDaBiblioteca'
import { formatarPreco } from '@app/renderer/src/formato'
import { useAlertas } from '@app/renderer/src/usePagina'
import { Arte } from '@app/renderer/src/componentes/Imagens'
import { DadosDoJogo } from '@app/renderer/src/telas/Inicio'
import { jogadosRecentemente, maisJogados, pertoDeCompletar } from '@app/renderer/src/jogos'
import { Cabecalho } from '../Cabecalho'
import { Fileira } from '../Cartao'
import { JogosDoCelular } from '../JogosDoCelular'
import type { Motor } from '../motor/motor'
import { t } from '@app/compartilhado/idioma'

interface Props {
  motor: Motor
  jogos: JogoNaTela[]
  aoAbrir: (id: string) => void
  aoAbrirDaLoja: (jogo: JogoDeFora) => void
  aoFalhar: (erro: string) => void
  aoAtualizar: () => Promise<void>
  abrirBiblioteca: () => void
}

export function Inicio({ motor, jogos, aoAbrir, aoAbrirDaLoja, aoFalhar, aoAtualizar, abrirBiblioteca }: Props) {
  const [ultimo, ...recentes] = jogadosRecentemente(jogos)
  const precosBons = useAlertas().alertas?.filter((a) => a.chegou) ?? []
  return (
    <>
      <Cabecalho titulo={t('Início')} aoAtualizar={aoAtualizar}>
        <SeloAlpha />
      </Cabecalho>
      {precosBons.map((a) => (
        <button key={a.appId} type="button" className="preco-bom" onClick={() => aoAbrirDaLoja(a)}>
          <BellRing aria-hidden size={22} />
          <span>
            <strong>{t('{nome} chegou ao seu preço', { nome: a.nome })}</strong>
            {a.preco ? t('{preco} na Steam', { preco: formatarPreco(a.preco.centavos) }) : t('Grátis na Steam')}
          </span>
        </button>
      ))}
      {ultimo ? (
        <button type="button" className="destaque" onClick={() => aoAbrir(ultimo.id)}>
          <Arte key={ultimo.id} jogo={ultimo} />
          <span className="chamada">{t('Jogado por último')}</span>
          <strong>{ultimo.nome}</strong>
          <DadosDoJogo jogo={ultimo} />
        </button>
      ) : (
        <p className="nota">
          {t('O último jogo que você abrir na Steam aparece aqui. Se você entrou de outra forma, ligue a Steam à sua conta em Configurações.')}
        </p>
      )}
      <JogosDoCelular motor={motor} aoFalhar={aoFalhar} />
      <Fileira titulo={t('Jogados recentemente')} jogos={recentes} mais={abrirBiblioteca} aoAbrir={aoAbrir} />
      <Fileira titulo={t('Favoritos')} jogos={jogos.filter((j) => j.favorito)} aoAbrir={aoAbrir} />
      <Fileira titulo={t('Perto dos 100%')} jogos={pertoDeCompletar(jogos)} legenda="conquistas" aoAbrir={aoAbrir} />
      <Fileira titulo={t('Mais jogados')} jogos={maisJogados(jogos)} aoAbrir={aoAbrir} />
    </>
  )
}
