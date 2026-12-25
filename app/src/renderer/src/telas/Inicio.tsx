import { Clock, Library, Trophy } from 'lucide-react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { BotaoJogar } from '../componentes/BotaoJogar'
import { Fileira } from '../componentes/Fileira'
import { Arte } from '../componentes/Imagens'
import { IconeLoja } from '../componentes/Loja'
import { NOMES_DAS_LOJAS, formatarUso } from '../formato'
import { jogadosRecentemente, pertoDeCompletar, type Filtro } from '../jogos'
import { localidade, t } from '../../../compartilhado/idioma'

interface Props {
  jogos: JogoNaTela[]
  abrirBiblioteca: (filtro?: Filtro) => void
  aoAbrir: (id: string) => void
  aoFalhar: (erro: string) => void
}

export function Inicio({ jogos, abrirBiblioteca, aoAbrir, aoFalhar }: Props) {
  const [ultimo, ...recentes] = jogadosRecentemente(jogos)
  const comum = { aoAbrir, aoFalhar }
  if (!ultimo) {
    return (
      <section className="destaque vazia">
        <h1>{t('Seus jogos, em um só lugar.')}</h1>
        <p>{t('O último jogo que você abrir aparece aqui, pronto para continuar.')}</p>
        <div className="acoes">
          <button type="button" className="principal" onClick={() => abrirBiblioteca()}>
            <Library aria-hidden size={18} />
            {t('Abrir biblioteca')}
          </button>
        </div>
      </section>
    )
  }
  return (
    <>
      <section className="destaque">
        <Arte key={ultimo.id} jogo={ultimo} />
        <p className="chamada">{t('Continue jogando')}</p>
        <h1>{ultimo.nome}</h1>
        <DadosDoJogo jogo={ultimo} />
        <div className="acoes">
          <BotaoJogar jogo={ultimo} aoFalhar={aoFalhar} />
          <button type="button" className="secundario" onClick={() => aoAbrir(ultimo.id)}>
            {t('Ver detalhes')}
          </button>
        </div>
      </section>
      <Fileira
        titulo={t('Jogados recentemente')}
        jogos={recentes}
        mais={{ nome: t('Ver biblioteca'), abrir: () => abrirBiblioteca() }}
        {...comum}
      />
      <Fileira
        titulo={t('Favoritos')}
        jogos={jogos.filter((j) => j.favorito)}
        mais={{ nome: t('Ver favoritos'), abrir: () => abrirBiblioteca('favoritos') }}
        {...comum}
      />
      <Fileira
        titulo={t('Perto dos 100%')}
        jogos={pertoDeCompletar(jogos)}
        legenda="conquistas"
        {...comum}
      />
    </>
  )
}

export function DadosDoJogo({ jogo }: { jogo: JogoNaTela }) {
  const loja = NOMES_DAS_LOJAS[jogo.origem]
  return (
    <ul className="dados">
      {loja && (
        <li>
          <IconeLoja origem={jogo.origem} />
          {loja}
        </li>
      )}
      <li>
        <Clock aria-hidden size={16} />
        {formatarUso(jogo)}
      </li>
      {jogo.conquistas && (
        <li>
          <Trophy aria-hidden size={16} />
          {t('{feitas} de', { feitas: jogo.conquistas.feitas.toLocaleString(localidade()) })}{' '}
          {t('{total} conquistas', { total: jogo.conquistas.total.toLocaleString(localidade()) })}
        </li>
      )}
    </ul>
  )
}
