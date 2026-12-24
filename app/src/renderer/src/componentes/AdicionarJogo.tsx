import {
  Box,
  ChevronRight,
  Copy,
  Download,
  Folder,
  FolderSearch,
  Gamepad2,
  ShieldCheck,
  type LucideIcon
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type {
  ComoAbrir,
  EmuladorNaTela,
  ExecutavelEscolhido,
  InfoApp,
  JogoNaTela,
  PastaDeJogo,
  Resultado
} from '../../../compartilhado/api'
import { NOMES_DAS_LOJAS, contar } from '../formato'
import { AdicionarTorrent } from './AdicionarTorrent'
import { Dialogo } from './Dialogo'
import { CampoNome } from './DialogosJogo'
import { IconeLoja } from './Loja'

type Forma = 'pc' | 'importar' | 'emulador' | 'recomp' | 'torrent'

const FORMAS: { id: Forma; nome: string; texto: string; icone: LucideIcon }[] = [
  { id: 'pc', nome: 'Jogo do PC', texto: 'Escolha um executável ou uma pasta.', icone: Folder },
  { id: 'importar', nome: 'Importar de outro launcher', texto: 'Encontre jogos da Steam, Epic e GOG.', icone: Copy },
  { id: 'emulador', nome: 'Emulador', texto: 'Associe uma ROM ao emulador de sua escolha.', icone: Gamepad2 },
  { id: 'recomp', nome: 'Recompilação nativa', texto: 'Selecione o executável de um recomp.', icone: Box },
  { id: 'torrent', nome: 'Torrent', texto: 'Abra um arquivo .torrent ou cole um link magnet.', icone: Download }
]

interface Props {
  jogos: JogoNaTela[]
  /** Um torrent começou a ser baixado. */
  aoBaixar: () => void
  aoFechar: () => void
}

/** Todas as formas de pôr um jogo na biblioteca. */
export function AdicionarJogo({ jogos, aoBaixar, aoFechar }: Props) {
  const [forma, setForma] = useState<Forma | null>(null)
  const passo = { aoVoltar: () => setForma(null), aoFechar }
  if (forma === 'pc' || forma === 'recomp') return <EscolherPrograma recomp={forma === 'recomp'} {...passo} />
  if (forma === 'importar') return <Importar jogos={jogos} {...passo} />
  if (forma === 'emulador') return <Emulador {...passo} />
  if (forma === 'torrent') return <AdicionarTorrent aoBaixar={aoBaixar} {...passo} />
  return (
    <Dialogo
      titulo="Adicionar jogo"
      subtitulo="Como você quer adicionar o jogo à sua biblioteca?"
      confirmar={null}
      comX
      aoFechar={aoFechar}
    >
      <ul className="formas">
        {FORMAS.map(({ id, nome, texto, icone: Icone }) => (
          <li key={id}>
            <button type="button" className={`forma ${id}`} onClick={() => setForma(id)}>
              <span>
                <Icone aria-hidden size={28} />
              </span>
              <span>
                <strong>{nome}</strong>
                <small>{texto}</small>
              </span>
              <ChevronRight aria-hidden size={22} />
            </button>
          </li>
        ))}
      </ul>
      <p className="autorizacao">
        <ShieldCheck aria-hidden size={22} />
        Use apenas arquivos que você tem autorização para baixar e compartilhar.
      </p>
    </Dialogo>
  )
}

interface Passo {
  aoVoltar?: () => void
  aoFechar: () => void
}

/** Linha com o que foi escolhido e o botão que abre a janela do sistema. */
export function Escolha(props: { rotulo: string; valor: string | null; vazio: string; icone: ReactNode; aoEscolher: () => void }) {
  const { rotulo, valor, vazio, icone, aoEscolher } = props
  return (
    <div className="escolha-de-arquivo">
      <strong>{rotulo}</strong>
      <div>
        {icone}
        <span title={valor ?? undefined}>{valor ?? vazio}</span>
        <button type="button" aria-label={`${valor ? 'Alterar' : 'Escolher'}: ${rotulo}`} onClick={aoEscolher}>
          {valor ? 'Alterar' : 'Escolher'}
        </button>
      </div>
    </div>
  )
}

const nomeDoArquivo = (caminho: string) => caminho.split(/[\\/]/).pop() ?? caminho

/** Escolhe o programa do jogo por arquivo ou por pasta. Um download já chega com a pasta procurada. */
export function EscolherPrograma({ recomp = false, inicial = null, aoVoltar, aoFechar }: Passo & { recomp?: boolean; inicial?: PastaDeJogo | null }) {
  const [achado, setAchado] = useState<PastaDeJogo | null>(inicial)
  const [escolhido, setEscolhido] = useState<ExecutavelEscolhido | null>(inicial?.achados[0] ?? null)
  const [nome, setNome] = useState(escolhido?.nomeSugerido ?? '')
  const [procurando, setProcurando] = useState(false)
  const escolher = (novo: ExecutavelEscolhido | null) => {
    setEscolhido(novo)
    setNome(novo?.nomeSugerido ?? '')
  }
  const porArquivo = async () => {
    const novo = await window.kymera.escolherExecutavel()
    if (!novo) return
    setAchado(null)
    escolher(novo)
  }
  const porPasta = async () => {
    setProcurando(true)
    const nova = await window.kymera.escolherPastaDoJogo().finally(() => setProcurando(false))
    if (!nova) return
    setAchado(nova)
    escolher(nova.achados[0] ?? null)
  }
  const adicionar = async (): Promise<Resultado> => {
    if (!escolhido) return { ok: false, erro: 'Escolha o arquivo do jogo.' }
    const como: ComoAbrir | undefined = recomp ? { tipo: 'recomp' } : undefined
    return window.kymera.adicionarJogo(nome, escolhido.caminho, como)
  }
  return (
    <Dialogo
      titulo={recomp ? 'Recompilação nativa' : 'Jogo do PC'}
      subtitulo={
        recomp
          ? 'O recomp abre direto, sem emulador. O Kymera não traz nem converte jogos.'
          : 'Escolha o arquivo que abre o jogo ou a pasta em que ele está.'
      }
      confirmar="Adicionar"
      ocupado={!escolhido || procurando}
      aoVoltar={aoVoltar}
      aoConfirmar={adicionar}
      aoFechar={aoFechar}
    >
      <div className="duas-escolhas">
        <button type="button" className="secundario" onClick={porArquivo}>
          <Folder aria-hidden size={18} />
          Escolher arquivo
        </button>
        <button type="button" className="secundario" onClick={porPasta}>
          <FolderSearch aria-hidden size={18} />
          Escolher pasta
        </button>
      </div>
      {procurando && <p role="status">Procurando o jogo na pasta…</p>}
      {achado && achado.achados.length === 0 && (
        <p role="status">
          Não achei um programa que abra o jogo em “{nomeDoArquivo(achado.pasta)}”. Se houver um instalador ou um arquivo
          compactado, instale ou extraia o jogo e escolha a pasta nova.
        </p>
      )}
      {achado && achado.achados.length > 1 && (
        <fieldset className="programas">
          <legend>Qual destes abre o jogo?</legend>
          {achado.achados.map((programa) => (
            <label key={programa.caminho}>
              <input
                type="radio"
                name="programa"
                checked={escolhido?.caminho === programa.caminho}
                onChange={() => escolher(programa)}
              />
              <span>{programa.caminho.slice(achado.pasta.length + 1)}</span>
            </label>
          ))}
        </fieldset>
      )}
      {escolhido && (
        <>
          <CampoNome key={escolhido.caminho} valor={nome} aoMudar={setNome} />
          <p className="caminho">{escolhido.caminho}</p>
        </>
      )}
    </Dialogo>
  )
}

function Emulador({ aoVoltar, aoFechar }: Passo) {
  const [rom, setRom] = useState<ExecutavelEscolhido | null>(null)
  const [nome, setNome] = useState('')
  const [emuladores, setEmuladores] = useState<EmuladorNaTela[]>([])
  const [caminho, setCaminho] = useState('')
  const [nucleo, setNucleo] = useState<string | null>(null)
  useEffect(() => {
    void window.kymera.verEmuladores().then((lista) => {
      setEmuladores(lista)
      setCaminho((atual) => atual || (lista[0]?.caminho ?? ''))
    })
  }, [])
  const emulador = emuladores.find((e) => e.caminho === caminho)

  const escolherRom = async () => {
    const nova = await window.kymera.escolherRom()
    if (!nova) return
    setRom(nova)
    setNome(nova.nomeSugerido)
  }
  const escolherEmulador = async () => {
    const novo = await window.kymera.escolherEmulador()
    if (!novo) return
    setEmuladores((lista) => [novo, ...lista.filter((e) => e.caminho !== novo.caminho)])
    setCaminho(novo.caminho)
  }
  const adicionar = async (): Promise<Resultado> => {
    if (!rom || !emulador) return { ok: false, erro: 'Escolha a ROM e o emulador.' }
    return window.kymera.adicionarJogo(nome, rom.caminho, {
      tipo: 'emulador',
      emulador: emulador.caminho,
      ...(nucleo && emulador.pedeNucleo && { nucleo })
    })
  }
  return (
    <Dialogo
      titulo="Emulador"
      subtitulo="Escolha a ROM e o emulador que a abre."
      confirmar="Adicionar"
      ocupado={!rom || !emulador || (emulador.pedeNucleo && !nucleo)}
      aoVoltar={aoVoltar}
      aoConfirmar={adicionar}
      aoFechar={aoFechar}
    >
      <Escolha
        rotulo="ROM"
        valor={rom && nomeDoArquivo(rom.caminho)}
        vazio="Nenhum arquivo escolhido"
        icone={<Gamepad2 aria-hidden size={20} />}
        aoEscolher={escolherRom}
      />
      <div className="campo">
        <label htmlFor="emulador">Emulador</label>
        <div className="com-botao">
          <select id="emulador" value={caminho} disabled={emuladores.length === 0} onChange={(e) => setCaminho(e.target.value)}>
            {emuladores.length === 0 && <option value="">Nenhum encontrado</option>}
            {emuladores.map((e) => (
              <option key={e.caminho} value={e.caminho}>
                {e.nome}
              </option>
            ))}
          </select>
          <button type="button" className="secundario" onClick={escolherEmulador}>
            Escolher outro
          </button>
        </div>
      </div>
      {emulador?.pedeNucleo && (
        <>
          <Escolha
            rotulo="Núcleo"
            valor={nucleo && nomeDoArquivo(nucleo)}
            vazio="Nenhum núcleo escolhido"
            icone={<Box aria-hidden size={20} />}
            aoEscolher={async () => setNucleo((await window.kymera.escolherNucleo()) ?? nucleo)}
          />
          <p className="nota">O {emulador.nome} precisa do núcleo que imita o console do jogo.</p>
        </>
      )}
      {rom && <CampoNome key={rom.caminho} valor={nome} aoMudar={setNome} />}
    </Dialogo>
  )
}

const LOJAS = ['steam', 'epic', 'gog'] as const

function Importar({ jogos, aoVoltar, aoFechar }: Passo & { jogos: JogoNaTela[] }) {
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [sistema, setSistema] = useState<InfoApp['sistema'] | null>(null)
  const importar = async (): Promise<Resultado> => {
    setResultado(null)
    setResultado(await window.kymera.importarJogos())
    return { ok: true }
  }
  const comecou = useRef(false)
  useEffect(() => {
    void window.kymera.infoApp().then((info) => setSistema(info.sistema))
    if (comecou.current) return
    comecou.current = true
    void importar()
  }, [])
  // A Epic e a GOG só têm launcher no Windows.
  const lojas = LOJAS.filter((loja) => loja === 'steam' || sistema !== 'linux')
  const deuCerto = resultado?.ok === true
  return (
    <Dialogo
      titulo="Importar de outro launcher"
      subtitulo={
        sistema === 'linux'
          ? 'O Kymera procura os jogos da Steam. No Linux, a Epic e a GOG não têm launcher próprio.'
          : 'O Kymera procura os jogos da Steam, da Epic e da GOG.'
      }
      confirmar={deuCerto || !resultado ? 'Concluir' : 'Procurar de novo'}
      cancelar={deuCerto || !resultado ? null : 'Fechar'}
      ocupado={!resultado}
      fecharAoConfirmar={deuCerto}
      aoVoltar={aoVoltar}
      aoConfirmar={deuCerto ? async () => ({ ok: true }) : importar}
      aoFechar={aoFechar}
    >
      {!resultado && <p role="status">Procurando os seus jogos…</p>}
      {resultado && !resultado.ok && <p role="status">{resultado.erro}</p>}
      {deuCerto && (
        <ul className="lojas-importadas">
          {lojas.map((loja) => (
            <li key={loja}>
              <IconeLoja origem={loja} size={24} />
              <strong>{NOMES_DAS_LOJAS[loja]}</strong>
              <span>{contar(jogos.filter((j) => j.origem === loja).length, 'jogo', 'jogos')} na biblioteca</span>
            </li>
          ))}
        </ul>
      )}
    </Dialogo>
  )
}
