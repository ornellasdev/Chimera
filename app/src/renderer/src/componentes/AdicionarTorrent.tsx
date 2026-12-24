import { ChevronDown, File, Folder, Info, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { PastaDosDownloads, Resultado, TorrentNaTela } from '../../../compartilhado/api'
import { contar, formatarTamanho } from '../formato'
import { Dialogo } from './Dialogo'

interface Props {
  aoVoltar?: () => void
  aoBaixar: () => void
  aoFechar: () => void
}

/** Abre um torrent da pessoa e mostra o que há nele antes de baixar. */
export function AdicionarTorrent({ aoVoltar, aoBaixar, aoFechar }: Props) {
  const [torrent, setTorrent] = useState<TorrentNaTela | null>(null)
  const [link, setLink] = useState('')
  const [procurando, setProcurando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  // Quem fecha a janela no meio da procura não quer continuar aparecendo para os outros.
  useEffect(() => () => void window.kymera.downloads.desistir(), [])

  if (torrent) return <Revisar torrent={torrent} aoBaixar={aoBaixar} aoVoltar={() => setTorrent(null)} aoFechar={aoFechar} />

  const abrirArquivo = async () => {
    setErro(null)
    const resultado = await window.kymera.downloads.abrirArquivo()
    if (!resultado.ok) setErro(resultado.erro)
    else if (resultado.torrent) setTorrent(resultado.torrent)
  }
  const buscar = async (): Promise<Resultado> => {
    setErro(null)
    setProcurando(true)
    const resultado = await window.kymera.downloads.abrirMagnet(link)
    setProcurando(false)
    if (resultado.ok) setTorrent(resultado.torrent)
    return resultado
  }
  return (
    <Dialogo
      titulo="Adicionar torrent"
      subtitulo="Abra um arquivo .torrent ou cole um link magnet."
      confirmar="Ver arquivos do link"
      ocupado={!link.trim()}
      fecharAoConfirmar={false}
      aoVoltar={aoVoltar}
      aoConfirmar={buscar}
      aoFechar={aoFechar}
    >
      <button type="button" className="secundario" disabled={procurando} onClick={abrirArquivo}>
        <File aria-hidden size={18} />
        Abrir arquivo .torrent
      </button>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      <label className="campo">
        Link magnet
        <input
          value={link}
          placeholder="magnet:?xt=urn:btih:…"
          readOnly={procurando}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => setLink(e.target.value)}
        />
      </label>
      {procurando ? (
        <p role="status">Procurando quem tem a lista de arquivos. Pode levar um minuto e meio…</p>
      ) : (
        <p className="recado">
          <Info aria-hidden size={22} />
          Para mostrar os arquivos de um link, o Kymera já se conecta a outros participantes, que podem ver seu IP. Com um
          arquivo .torrent, isso só acontece quando o download começa.
        </p>
      )}
      <p className="autorizacao">
        <ShieldCheck aria-hidden size={22} />
        Use apenas arquivos que você tem autorização para baixar e compartilhar.
      </p>
    </Dialogo>
  )
}

function Revisar({ torrent, aoBaixar, aoVoltar, aoFechar }: Props & { torrent: TorrentNaTela }) {
  const [destino, setDestino] = useState<PastaDosDownloads | null>(null)
  const [compartilhar, setCompartilhar] = useState(false)
  useEffect(() => void window.kymera.downloads.verPasta().then(setDestino), [])
  const { arquivos, nome, tamanho } = torrent
  const comecar = async (): Promise<Resultado> => {
    const resultado = await window.kymera.downloads.comecar(torrent.id, compartilhar)
    if (resultado.ok) aoBaixar()
    return resultado
  }
  return (
    <Dialogo
      titulo="Adicionar torrent"
      subtitulo="Revise os arquivos antes de iniciar."
      confirmar="Iniciar download"
      ocupado={!destino}
      aoVoltar={aoVoltar}
      aoConfirmar={comecar}
      aoFechar={aoFechar}
    >
      <details className="arquivos-do-torrent">
        <summary>
          <File aria-hidden size={22} />
          <span>
            <strong title={nome}>{nome}</strong>
            <small>{contar(arquivos.length, 'arquivo', 'arquivos')}</small>
          </span>
          <strong>{formatarTamanho(tamanho)}</strong>
          <ChevronDown aria-hidden size={18} />
        </summary>
        <ul>
          {arquivos.slice(0, 500).map((a) => (
            <li key={a.nome}>
              <span>{a.nome}</span>
              <span>{formatarTamanho(a.tamanho)}</span>
            </li>
          ))}
          {arquivos.length > 500 && <li>e mais {contar(arquivos.length - 500, 'arquivo', 'arquivos')}</li>}
        </ul>
      </details>
      <div className="escolha-de-arquivo">
        <strong>Salvar em</strong>
        <div>
          <Folder aria-hidden size={22} />
          <span title={destino?.pasta}>{destino?.pasta ?? '…'}</span>
          <button
            type="button"
            aria-label="Alterar a pasta"
            onClick={async () => setDestino((await window.kymera.downloads.escolherPasta()) ?? destino)}
          >
            Alterar
          </button>
        </div>
        {destino?.livre != null && (
          <small className={destino.livre < tamanho ? 'erro' : undefined}>{formatarTamanho(destino.livre)} livres</small>
        )}
      </div>
      <p className="recado">
        <Info aria-hidden size={22} />
        <span>
          Outros participantes podem ver seu IP e receber partes do arquivo.
          <small>O Kymera não consegue ocultar o IP em torrents. Para isso, ligue uma VPN antes de iniciar.</small>
        </span>
      </p>
      <label className="com-som">
        <input type="checkbox" checked={compartilhar} onChange={(e) => setCompartilhar(e.target.checked)} />
        Continuar compartilhando após concluir
      </label>
      <p className="nada-executado">
        <ShieldCheck aria-hidden size={20} />
        Nada será executado automaticamente.
      </p>
    </Dialogo>
  )
}
