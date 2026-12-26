import {
  Box,
  ChevronRight,
  Copy,
  File,
  Folder,
  FolderSearch,
  ShieldCheck,
  type LucideIcon
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type {
  EmuladorNaTela,
  ExecutavelEscolhido,
  InfoApp,
  JogoNaTela,
  PastaDeJogo,
  Resultado
} from '../../../compartilhado/api'
import { NOMES_DAS_LOJAS, contar } from '../formato'
import { Dialogo } from './Dialogo'
import { CampoNome } from './DialogosJogo'
import { IconeLoja } from './Loja'
import { t } from '../../../compartilhado/idioma'

type Forma = 'pc' | 'importar'

const FORMAS: { id: Forma; nome: string; texto: string; icone: LucideIcon }[] = [
  { id: 'pc', nome: t('Jogo do PC'), texto: t('Escolha um executável ou uma pasta.'), icone: Folder },
  { id: 'importar', nome: t('Importar de outro launcher'), texto: t('Encontre jogos da Steam, Epic, GOG e Battle.net.'), icone: Copy }
]

interface Props {
  jogos: JogoNaTela[]
  aoFechar: () => void
}

/** Todas as formas de pôr um jogo na biblioteca. */
export function AdicionarJogo({ jogos, aoFechar }: Props) {
  const [forma, setForma] = useState<Forma | null>(null)
  const passo = { aoVoltar: () => setForma(null), aoFechar }
  if (forma === 'pc') return <JogoDoPc {...passo} />
  if (forma === 'importar') return <Importar jogos={jogos} {...passo} />
  return (
    <Dialogo
      titulo={t('Adicionar jogo')}
      subtitulo={t('Como você quer adicionar o jogo à sua biblioteca?')}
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
        {t('Use apenas arquivos que você tem autorização para usar.')}
      </p>
    </Dialogo>
  )
}

interface Passo {
  aoVoltar: () => void
  aoFechar: () => void
}

/** Linha com o que foi escolhido e o botão que abre a janela do sistema. */
function Escolha(props: { rotulo: string; valor: string | null; vazio: string; icone: ReactNode; aoEscolher: () => void }) {
  const { rotulo, valor, vazio, icone, aoEscolher } = props
  return (
    <div className="escolha-de-arquivo">
      <strong>{rotulo}</strong>
      <div>
        {icone}
        <span title={valor ?? undefined}>{valor ?? vazio}</span>
        <button type="button" aria-label={`${valor ? t('Alterar') : t('Escolher')}: ${rotulo}`} onClick={aoEscolher}>
          {valor ? t('Alterar') : t('Escolher')}
        </button>
      </div>
    </div>
  )
}

const nomeDoArquivo = (caminho: string) => caminho.split(/[\\/]/).pop() ?? caminho

/** O jogo abre sozinho ou com outro programa. */
function JogoDoPc({ aoVoltar, aoFechar }: Passo) {
  const [comOutro, setComOutro] = useState(false)
  return comOutro ? (
    <ComOutroPrograma aoVoltar={() => setComOutro(false)} aoFechar={aoFechar} />
  ) : (
    <EscolherExecutavel aoVoltar={aoVoltar} aoFechar={aoFechar} aoUsarOutro={() => setComOutro(true)} />
  )
}

/** Escolhe o executável do jogo por arquivo ou por pasta. */
function EscolherExecutavel({ aoVoltar, aoFechar, aoUsarOutro }: Passo & { aoUsarOutro: () => void }) {
  const [achado, setAchado] = useState<PastaDeJogo | null>(null)
  const [escolhido, setEscolhido] = useState<ExecutavelEscolhido | null>(null)
  const [nome, setNome] = useState('')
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
    if (!escolhido) return { ok: false, erro: t('Escolha o arquivo do jogo.') }
    return window.kymera.adicionarJogo(nome, escolhido.caminho)
  }
  return (
    <Dialogo
      titulo={t('Jogo do PC')}
      subtitulo={t('Escolha o arquivo que abre o jogo ou a pasta em que ele está.')}
      confirmar={t('Adicionar')}
      ocupado={!escolhido || procurando}
      aoVoltar={aoVoltar}
      aoConfirmar={adicionar}
      aoFechar={aoFechar}
    >
      <div className="duas-escolhas">
        <button type="button" className="secundario" onClick={porArquivo}>
          <Folder aria-hidden size={18} />
          {t('Escolher arquivo')}
        </button>
        <button type="button" className="secundario" onClick={porPasta}>
          <FolderSearch aria-hidden size={18} />
          {t('Escolher pasta')}
        </button>
      </div>
      {!achado && !escolhido && !procurando && (
        <button type="button" className="mais" onClick={aoUsarOutro}>
          {t('Abrir com outro programa')}
        </button>
      )}
      {procurando && <p role="status">{t('Procurando o jogo na pasta…')}</p>}
      {achado && achado.achados.length === 0 && (
        <p role="status">
          {t('Não achei um programa que abra o jogo em “{pasta}”. Se houver um instalador ou um arquivo compactado, instale ou extraia o jogo e escolha a pasta nova.', { pasta: nomeDoArquivo(achado.pasta) })}
        </p>
      )}
      {achado && achado.achados.length > 1 && (
        <fieldset className="programas">
          <legend>{t('Qual destes abre o jogo?')}</legend>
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

/** O arquivo do jogo e o programa que o abre. */
function ComOutroPrograma({ aoVoltar, aoFechar }: Passo) {
  const [arquivo, setArquivo] = useState<ExecutavelEscolhido | null>(null)
  const [nome, setNome] = useState('')
  const [programas, setProgramas] = useState<EmuladorNaTela[]>([])
  const [caminho, setCaminho] = useState('')
  const [nucleo, setNucleo] = useState<string | null>(null)
  useEffect(() => {
    void window.kymera.verEmuladores().then((lista) => {
      setProgramas(lista)
      setCaminho((atual) => atual || (lista[0]?.caminho ?? ''))
    })
  }, [])
  const programa = programas.find((p) => p.caminho === caminho)

  const escolherArquivo = async () => {
    const novo = await window.kymera.escolherRom()
    if (!novo) return
    setArquivo(novo)
    setNome(novo.nomeSugerido)
  }
  const escolherPrograma = async () => {
    const novo = await window.kymera.escolherEmulador()
    if (!novo) return
    setProgramas((lista) => [novo, ...lista.filter((p) => p.caminho !== novo.caminho)])
    setCaminho(novo.caminho)
  }
  const adicionar = async (): Promise<Resultado> => {
    if (!arquivo || !programa) return { ok: false, erro: t('Escolha o programa e o arquivo.') }
    return window.kymera.adicionarJogo(nome, arquivo.caminho, {
      tipo: 'emulador',
      emulador: programa.caminho,
      ...(nucleo && programa.pedeNucleo && { nucleo })
    })
  }
  return (
    <Dialogo
      titulo={t('Abrir com outro programa')}
      subtitulo={t('Escolha o programa e o arquivo. O Kymera não fornece jogos nem outros programas.')}
      confirmar={t('Adicionar')}
      ocupado={!arquivo || !programa || (programa.pedeNucleo && !nucleo)}
      aoVoltar={aoVoltar}
      aoConfirmar={adicionar}
      aoFechar={aoFechar}
    >
      <div className="campo">
        <label htmlFor="programa">{t('Programa')}</label>
        <div className="com-botao">
          <select id="programa" value={caminho} disabled={programas.length === 0} onChange={(e) => setCaminho(e.target.value)}>
            {programas.length === 0 && <option value="">{t('Nenhum escolhido')}</option>}
            {programas.map((p) => (
              <option key={p.caminho} value={p.caminho}>
                {p.nome}
              </option>
            ))}
          </select>
          <button type="button" className="secundario" onClick={escolherPrograma}>
            {t('Escolher outro')}
          </button>
        </div>
      </div>
      {programa?.pedeNucleo && (
        <>
          <Escolha
            rotulo={t('Núcleo')}
            valor={nucleo && nomeDoArquivo(nucleo)}
            vazio={t('Nenhum núcleo escolhido')}
            icone={<Box aria-hidden size={20} />}
            aoEscolher={async () => setNucleo((await window.kymera.escolherNucleo()) ?? nucleo)}
          />
          <p className="nota">{t('O {nome} precisa de um núcleo para abrir o arquivo.', { nome: programa.nome })}</p>
        </>
      )}
      <Escolha
        rotulo={t('Arquivo')}
        valor={arquivo && nomeDoArquivo(arquivo.caminho)}
        vazio={t('Nenhum arquivo escolhido')}
        icone={<File aria-hidden size={20} />}
        aoEscolher={escolherArquivo}
      />
      {arquivo && <CampoNome key={arquivo.caminho} valor={nome} aoMudar={setNome} />}
    </Dialogo>
  )
}

const LOJAS = ['steam', 'epic', 'gog', 'battlenet'] as const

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
  // No Linux, o Battle.net roda pelo Wine, e a Epic e a GOG são abertas por outros programas.
  const lojas = LOJAS.filter((loja) => loja === 'steam' || loja === 'battlenet' || sistema !== 'linux')
  const deuCerto = resultado?.ok === true
  return (
    <Dialogo
      titulo={t('Importar de outro launcher')}
      subtitulo={
        sistema === 'linux'
          ? t('O Kymera procura os jogos da Steam e do Battle.net. No Linux, a Epic e a GOG não têm launcher próprio.')
          : t('O Kymera procura os jogos da Steam, da Epic, da GOG e do Battle.net.')
      }
      confirmar={deuCerto || !resultado ? t('Concluir') : t('Procurar de novo')}
      cancelar={deuCerto || !resultado ? null : t('Fechar')}
      ocupado={!resultado}
      fecharAoConfirmar={deuCerto}
      aoVoltar={aoVoltar}
      aoConfirmar={deuCerto ? async () => ({ ok: true }) : importar}
      aoFechar={aoFechar}
    >
      {!resultado && <p role="status">{t('Procurando os seus jogos…')}</p>}
      {resultado && !resultado.ok && <p role="status">{resultado.erro}</p>}
      {deuCerto && (
        <ul className="lojas-importadas">
          {lojas.map((loja) => (
            <li key={loja}>
              <IconeLoja origem={loja} size={24} />
              <strong>{NOMES_DAS_LOJAS[loja]}</strong>
              <span>{t('{quantos} na biblioteca', { quantos: contar(jogos.filter((j) => j.origem === loja).length, t('jogo'), t('jogos')) })}</span>
            </li>
          ))}
        </ul>
      )}
    </Dialogo>
  )
}
