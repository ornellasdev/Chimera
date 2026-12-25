import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import toque from '../../../../../Sons/OGG/geral.ogg'
import {
  abrirCamera,
  abrirMicrofone,
  aparelhoEscolhido,
  criarMedidor,
  escolherAparelho,
  escolheSaida,
  explicarFalha,
  listarAparelhos,
  traduzirNome,
  useEscolhido,
  usarSaida,
  type Aparelho,
  type TipoDeAparelho
} from '../voz/aparelhos'
import { useVoz } from '../voz/contexto'

const MEDIR_MS = 60

/** Escolhe e testa o microfone, a saída de som e a câmera deste aparelho. Vale também no meio da chamada. */
export function Aparelhos() {
  const { chamada } = useVoz()
  const [testando, setTestando] = useState<'microfone' | 'camera' | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  /** Muda quando os nomes dos aparelhos podem ter aparecido. */
  const [vez, setVez] = useState(0)
  const abriu = () => setVez((v) => v + 1)
  const testar = (qual: 'microfone' | 'camera') => {
    setErro(null)
    setTestando((atual) => (atual === qual ? null : qual))
  }
  const falhar = (motivo: string) => {
    setErro(motivo)
    setTestando(null)
  }
  const tocar = async () => {
    setErro(null)
    const som = new Audio(toque)
    try {
      await usarSaida(som)
      await som.play()
    } catch (falha) {
      console.error('Testar o som:', falha)
      setErro('Não foi possível tocar por esse aparelho. Escolha outro.')
    }
  }
  return (
    <div className="aparelhos">
      <Escolha
        tipo="audioinput"
        rotulo={escolheSaida ? 'Microfone' : 'Microfone e som'}
        vez={vez}
        aoMudar={() => void chamada.trocarMicrofone()}
      >
        <button type="button" className="secundario" onClick={() => testar('microfone')}>
          {testando === 'microfone' ? 'Parar o teste' : 'Testar microfone'}
        </button>
      </Escolha>
      {testando === 'microfone' && <TesteDoMicrofone aoAbrir={abriu} aoFalhar={falhar} />}
      {escolheSaida ? (
        <Escolha tipo="audiooutput" rotulo="Saída de som" vez={vez} aoMudar={() => chamada.trocarSaida()}>
          <button type="button" className="secundario" onClick={() => void tocar()}>
            Tocar um som
          </button>
        </Escolha>
      ) : (
        <p className="nota">No Android, a chamada usa o mesmo aparelho para você falar e ouvir.</p>
      )}
      <Escolha tipo="videoinput" rotulo="Câmera" vez={vez} aoMudar={() => void chamada.trocarCamera()}>
        <button type="button" className="secundario" onClick={() => testar('camera')}>
          {testando === 'camera' ? 'Fechar a câmera' : 'Ver a câmera'}
        </button>
      </Escolha>
      {testando === 'camera' && <TesteDaCamera aoAbrir={abriu} aoFalhar={falhar} />}
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
    </div>
  )
}

interface PropsDaEscolha {
  tipo: TipoDeAparelho
  rotulo: string
  vez: number
  aoMudar: () => void
  children?: ReactNode
}

export function Escolha({ tipo, rotulo, vez, aoMudar, children }: PropsDaEscolha) {
  const [ligados, setLigados] = useState<Aparelho[] | null>(null)
  const escolhido = useEscolhido(tipo)
  const campo = useId()
  useEffect(() => {
    let vale = true
    const ler = () => void listarAparelhos(tipo).then((lista) => vale && setLigados(lista))
    ler()
    navigator.mediaDevices?.addEventListener('devicechange', ler)
    return () => {
      vale = false
      navigator.mediaDevices?.removeEventListener('devicechange', ler)
    }
  }, [tipo, vez])

  const salvo = aparelhoEscolhido(tipo)
  // O navegador pode ter trocado o id do mesmo aparelho.
  const atual = ligados?.find((a) => a.id === escolhido) ?? ligados?.find((a) => a.nome === salvo?.nome)
  const ausente = salvo && ligados && !atual
  return (
    <div className="aparelho">
      <div className="campo">
        <label htmlFor={campo}>{rotulo}</label>
        <select
          id={campo}
          value={atual?.id ?? escolhido}
          onChange={(e) => {
            escolherAparelho(tipo, ligados?.find((a) => a.id === e.target.value) ?? null)
            aoMudar()
          }}
        >
          <option value="">Padrão do sistema</option>
          {ausente && (
            <option value={salvo.id}>
              {traduzirNome(salvo.nome)} (desligado)
            </option>
          )}
          {ligados?.map((a) => (
            <option key={a.id} value={a.id}>
              {traduzirNome(a.nome)}
            </option>
          ))}
        </select>
      </div>
      {children}
    </div>
  )
}

interface PropsDoTeste {
  aoAbrir: () => void
  aoFalhar: (motivo: string) => void
}

/** Abre o aparelho enquanto o teste está na tela, e de novo quando a escolha muda. */
function useTeste(
  tipo: TipoDeAparelho,
  abrir: () => Promise<MediaStream>,
  usar: (imagemOuSom: MediaStream) => () => void,
  { aoAbrir, aoFalhar }: PropsDoTeste
) {
  const escolhido = useEscolhido(tipo)
  useEffect(() => {
    let vale = true
    let soltar = () => {}
    abrir().then(
      (aberto) => {
        const parar = () => aberto.getTracks().forEach((t) => t.stop())
        if (!vale) return parar()
        const terminar = usar(aberto)
        soltar = () => {
          terminar()
          parar()
        }
        aoAbrir()
      },
      (erro) => {
        console.error('Testar:', erro)
        if (vale) aoFalhar(explicarFalha(erro, tipo === 'videoinput' ? 'a câmera' : 'o microfone'))
      }
    )
    return () => {
      vale = false
      soltar()
    }
    // O resto muda a cada desenho da tela, e reabriria o aparelho.
  }, [escolhido])
}

function TesteDoMicrofone(props: PropsDoTeste) {
  const barra = useRef<HTMLMeterElement>(null)
  useTeste(
    'audioinput',
    abrirMicrofone,
    (microfone) => {
      const { medir, fechar } = criarMedidor(microfone)
      const relogio = setInterval(() => {
        // A raiz deixa a voz baixa visível.
        if (barra.current) barra.current.value = Math.sqrt(medir())
      }, MEDIR_MS)
      return () => {
        clearInterval(relogio)
        fechar()
      }
    },
    props
  )
  return (
    <div className="teste">
      <meter ref={barra} min={0} max={1} aria-label="Volume do microfone" />
      <p className="nota">Fale alguma coisa. Se a barra se mexer, o microfone funciona.</p>
    </div>
  )
}

function TesteDaCamera(props: PropsDoTeste) {
  const video = useRef<HTMLVideoElement>(null)
  useTeste(
    'videoinput',
    abrirCamera,
    (imagem) => {
      if (video.current) video.current.srcObject = imagem
      return () => {}
    },
    props
  )
  return (
    <div className="teste">
      <video ref={video} className="espelho" autoPlay playsInline muted aria-label="Sua câmera" />
      <p className="nota">Só você está vendo. A câmera fecha quando você sai daqui.</p>
    </div>
  )
}
