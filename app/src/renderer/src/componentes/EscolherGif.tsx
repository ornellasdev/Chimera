import { useEffect, useRef, useState } from 'react'
import type { GifAchado, GifNaTela } from '../../../compartilhado/api'
import { t } from '../../../compartilhado/idioma'

/** Tempo parado antes de buscar o que foi escrito. */
const PAUSA_MS = 400
/** Perto do fim da lista, os próximos já são buscados. */
const PERTO_DO_FIM = 300

/** Busca de GIFs no KLIPY, dentro de um quadro do `Menu`. Clicar em um fecha o quadro. */
export function EscolherGif({ aoEscolher }: { aoEscolher: (gif: GifNaTela) => void }) {
  const [busca, setBusca] = useState('')
  const [achados, setAchados] = useState<GifAchado[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const lista = useRef<HTMLDivElement>(null)
  /** Muda a cada busca, para uma resposta atrasada não valer. */
  const vez = useRef(0)
  const proxima = useRef<number | null>(null)

  const buscar = async (termo: string, pagina: number) => {
    const esta = vez.current
    proxima.current = null
    const resultado = await window.kymera.anexos.buscarGifs(termo, pagina)
    if (esta !== vez.current) return
    setErro(resultado.ok ? null : resultado.erro)
    if (!resultado.ok) return
    proxima.current = resultado.temMais ? pagina + 1 : null
    setAchados((antes) => {
      if (pagina === 1 || !antes) return resultado.gifs
      // Entre uma página e outra, os do momento podem mudar de lugar.
      return [...antes, ...resultado.gifs.filter((novo) => !antes.some((a) => a.id === novo.id))]
    })
  }
  const termo = busca.trim()
  useEffect(() => {
    vez.current++
    setAchados(null)
    setErro(null)
    lista.current?.scrollTo({ top: 0 })
    const prazo = setTimeout(() => void buscar(termo, 1), termo ? PAUSA_MS : 0)
    return () => clearTimeout(prazo)
  }, [termo])
  useEffect(() => () => void vez.current++, [])

  const aoRolar = () => {
    const { scrollTop, clientHeight, scrollHeight } = lista.current!
    if (proxima.current && scrollTop + clientHeight > scrollHeight - PERTO_DO_FIM) void buscar(termo, proxima.current)
  }
  return (
    <div className="gifs">
      <input
        type="search"
        // O KLIPY pede este texto, do jeito que está.
        placeholder="Search KLIPY"
        aria-label={t('Buscar GIF')}
        maxLength={100}
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        // O campo está dentro do formulário da mensagem.
        onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
      />
      <div ref={lista} onScroll={aoRolar}>
        {achados?.map(({ previa, ...gif }) => (
          <button
            key={gif.id}
            type="button"
            aria-label={gif.descricao || t('GIF sem descrição')}
            title={gif.descricao}
            // Cada linha se ajusta à largura, na ordem em que os GIFs chegam.
            style={{ flex: `${previa.largura / previa.altura} 1 ${Math.round((110 * previa.largura) / previa.altura)}px` }}
            onClick={() => aoEscolher(gif)}
          >
            <img src={previa.endereco} alt="" loading="lazy" draggable={false} />
          </button>
        ))}
        {!achados && !erro && <p role="status">{t('Buscando GIFs…')}</p>}
        {achados?.length === 0 && <p role="status">{t('Nenhum GIF com esse nome.')}</p>}
        {erro && <p role="alert">{erro}</p>}
      </div>
    </div>
  )
}
