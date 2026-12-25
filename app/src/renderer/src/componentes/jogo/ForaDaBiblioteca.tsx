import { useEffect, useState } from 'react'
import type { JogoDaLoja, JogoNaTela } from '../../../../compartilhado/api'
import { formatarPreco } from '../../formato'
import { Capa } from '../Imagens'
import { t } from '../../../../compartilhado/idioma'

const ESPERA_DA_BUSCA_MS = 500
const MENOR_BUSCA = 2

export interface JogoDeFora {
  appId: string
  nome: string
}

interface Props {
  busca: string
  jogos: JogoNaTela[]
  aoAbrir: (jogo: JogoDeFora) => void
}

/** O que a loja da Steam tem com o nome buscado e que não está na biblioteca. */
export function ForaDaBiblioteca({ busca, jogos, aoAbrir }: Props) {
  const termo = busca.trim()
  const [achados, setAchados] = useState<{ termo: string; jogos: JogoDaLoja[] } | null>(null)
  useEffect(() => {
    if (termo.length < MENOR_BUSCA) return setAchados(null)
    let atual = true
    // Só busca quando a pessoa para de digitar.
    const prazo = setTimeout(
      () =>
        void window.kymera.pagina.buscar(termo).then((resposta) => {
          // Sem a loja, a busca na biblioteca continua servindo.
          if (atual) setAchados(resposta.ok ? { termo, jogos: resposta.jogos } : null)
        }),
      ESPERA_DA_BUSCA_MS
    )
    return () => {
      atual = false
      clearTimeout(prazo)
    }
  }, [termo])

  const daPessoa = new Set(jogos.map((j) => j.id))
  const deFora = achados?.jogos.filter((j) => !daPessoa.has(`steam:${j.appId}`)) ?? []
  if (deFora.length === 0) return null
  return (
    <section className="fora-da-biblioteca" aria-label={t('Fora da sua biblioteca')}>
      <h2>{t('Fora da sua biblioteca')}</h2>
      <p className="nota">{t('Na loja da Steam, para “{termo}”', { termo: achados!.termo })}</p>
      <ul className="grade">
        {deFora.map((j) => (
          <li key={j.appId} className="cartao">
            <button type="button" className="abrir" aria-label={t('Ver {nome}', { nome: j.nome })} onClick={() => aoAbrir(j)}>
              <Capa jogo={{ ...j, id: `steam:${j.appId}` }} />
              <strong title={j.nome}>{j.nome}</strong>
              <span className="legenda">
                {j.preco ? formatarPreco(j.preco.centavos) : j.gratis ? t('Grátis') : t('Sem preço no Brasil')}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
