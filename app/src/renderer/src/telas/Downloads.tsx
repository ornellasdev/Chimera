import { ArrowLeft, Download, FolderOpen, Info, LibraryBig, Pause, Play, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { DownloadNaTela, PastaDeJogo, Resultado } from '../../../compartilhado/api'
import { EscolherPrograma } from '../componentes/AdicionarJogo'
import { AdicionarTorrent } from '../componentes/AdicionarTorrent'
import { Dialogo } from '../componentes/Dialogo'
import { Vazio } from '../componentes/Vazio'
import { contar, formatarFalta, formatarTamanho } from '../formato'

interface Props {
  downloads: DownloadNaTela[]
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
}

/** Andamento dos torrents. */
export function Downloads({ downloads, aoVoltar, aoFalhar }: Props) {
  const [adicionando, setAdicionando] = useState(false)
  const [removendo, setRemovendo] = useState<DownloadNaTela | null>(null)
  const [achado, setAchado] = useState<PastaDeJogo | null>(null)
  const naRede = downloads.some((d) => ['conferindo', 'baixando', 'compartilhando'].includes(d.estado))
  const paraBiblioteca = async (id: string) => {
    const resultado = await window.kymera.downloads.procurarJogo(id)
    if (resultado.ok) setAchado(resultado.achado)
    else aoFalhar(resultado.erro)
  }
  const botao = (
    <div className="acoes">
      <button type="button" className="principal" onClick={() => setAdicionando(true)}>
        <Plus aria-hidden size={18} />
        Adicionar torrent
      </button>
    </div>
  )
  return (
    <>
      <button type="button" className="voltar" onClick={aoVoltar}>
        <ArrowLeft aria-hidden size={18} />
        Minha biblioteca
      </button>
      <header className="cabecalho">
        <h1>Downloads</h1>
        {downloads.length > 0 && botao}
      </header>
      {downloads.length === 0 ? (
        <Vazio icone={Download} titulo="Nenhum download" texto="Abra um arquivo .torrent ou cole um link magnet.">
          {botao}
        </Vazio>
      ) : (
        <>
          {naRede && (
            <p className="recado">
              <Info aria-hidden size={22} />
              Enquanto um torrent baixa ou é compartilhado, outros participantes podem ver seu IP. Pause ou pare de compartilhar para sair da rede.
            </p>
          )}
          <ul className="downloads">
            {downloads.map((d) => (
              <Item
                key={d.id}
                download={d}
                aoFalhar={aoFalhar}
                aoRemover={() => setRemovendo(d)}
                aoAdicionar={() => void paraBiblioteca(d.id)}
              />
            ))}
          </ul>
          <p className="nota">Os downloads continuam enquanto o Kymera estiver aberto.</p>
        </>
      )}
      {adicionando && <AdicionarTorrent aoBaixar={() => {}} aoFechar={() => setAdicionando(false)} />}
      {removendo && <Remover download={removendo} aoFechar={() => setRemovendo(null)} />}
      {achado && <EscolherPrograma inicial={achado} aoFechar={() => setAchado(null)} />}
    </>
  )
}

function descrever(d: DownloadNaTela): string {
  const quanto = `${formatarTamanho(d.baixado)} de ${formatarTamanho(d.tamanho)}`
  switch (d.estado) {
    case 'conferindo':
      return 'Conferindo os arquivos…'
    case 'baixando':
      return [
        quanto,
        d.pessoas === 0 ? 'procurando participantes' : `${formatarTamanho(d.velocidade)}/s`,
        d.pessoas > 0 && contar(d.pessoas, 'participante', 'participantes'),
        d.velocidade > 0 && d.restante !== null && formatarFalta(d.restante)
      ]
        .filter(Boolean)
        .join(' · ')
    case 'pausado':
      return `Pausado · ${quanto}`
    case 'erro':
      return quanto
    case 'concluido':
      return `Concluído · ${formatarTamanho(d.tamanho)}`
    case 'compartilhando':
      return d.pessoas === 0
        ? `Concluído · ${formatarTamanho(d.tamanho)} · compartilhando, sem participantes agora`
        : `Concluído · ${formatarTamanho(d.tamanho)} · compartilhando com ${contar(d.pessoas, 'participante', 'participantes')} · ${formatarTamanho(d.envio)}/s`
  }
}

interface PropsDoItem {
  download: DownloadNaTela
  aoFalhar: (erro: string) => void
  aoRemover: () => void
  aoAdicionar: () => void
}

function Item({ download: d, aoFalhar, aoRemover, aoAdicionar }: PropsDoItem) {
  const { downloads } = window.kymera
  const fazer = async (acao: Promise<Resultado>) => {
    const resultado = await acao
    if (!resultado.ok) aoFalhar(`${d.nome}: ${resultado.erro}`)
  }
  const pronto = d.estado === 'concluido' || d.estado === 'compartilhando'
  const andando = d.estado === 'baixando' || d.estado === 'conferindo'
  // Sem arredondar para cima, 100% só aparece quando termina.
  const parte = Math.floor((d.baixado / d.tamanho) * 100)
  return (
    <li className={d.estado === 'pausado' ? 'pausado' : undefined}>
      <header>
        <h2 title={d.nome}>{d.nome}</h2>
        {!pronto && <span>{parte}%</span>}
      </header>
      {!pronto && (
        <div className="progresso" role="progressbar" aria-label={d.nome} aria-valuenow={parte} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${parte}%` }} />
        </div>
      )}
      <p>{descrever(d)}</p>
      {d.erro && (
        <p className="erro" role="alert">
          {d.erro}
        </p>
      )}
      <div className="acoes">
        {pronto && (
          <button type="button" className="principal" aria-label={`Adicionar ${d.nome} à biblioteca`} onClick={aoAdicionar}>
            <LibraryBig aria-hidden size={18} />
            Adicionar à biblioteca
          </button>
        )}
        {andando && (
          <button type="button" className="secundario" aria-label={`Pausar ${d.nome}`} onClick={() => void fazer(downloads.pausar(d.id))}>
            <Pause aria-hidden size={18} />
            Pausar
          </button>
        )}
        {(d.estado === 'pausado' || d.estado === 'erro') && (
          <button type="button" className="principal" aria-label={`Continuar ${d.nome}`} onClick={() => void fazer(downloads.continuar(d.id))}>
            <Play aria-hidden size={18} />
            Continuar
          </button>
        )}
        <button type="button" className="secundario" aria-label={`Abrir a pasta de ${d.nome}`} onClick={() => void fazer(downloads.abrirPasta(d.id))}>
          <FolderOpen aria-hidden size={18} />
          Abrir pasta
        </button>
        <label className="com-som">
          <input
            type="checkbox"
            checked={d.compartilhar}
            onChange={(e) => void fazer(downloads.compartilhar(d.id, e.target.checked))}
          />
          {pronto ? 'Compartilhar' : 'Compartilhar após concluir'}
        </label>
        <button type="button" className="icone" aria-label={`Remover ${d.nome}`} title="Remover" onClick={aoRemover}>
          <Trash2 aria-hidden size={18} />
        </button>
      </div>
    </li>
  )
}

function Remover({ download, aoFechar }: { download: DownloadNaTela; aoFechar: () => void }) {
  const pronto = download.estado === 'concluido' || download.estado === 'compartilhando'
  const [apagar, setApagar] = useState(!pronto)
  return (
    <Dialogo
      titulo="Remover download?"
      confirmar="Remover"
      perigo
      aoConfirmar={() => window.kymera.downloads.remover(download.id, apagar)}
      aoFechar={aoFechar}
    >
      <p>{download.nome} sai da lista de downloads.</p>
      <label className="com-som">
        <input type="checkbox" checked={apagar} onChange={(e) => setApagar(e.target.checked)} />
        <span>
          Mandar os arquivos para a lixeira
          {pronto && <small>Se o jogo está na biblioteca, ele deixa de abrir.</small>}
        </span>
      </label>
    </Dialogo>
  )
}
