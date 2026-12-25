import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode } from 'react'
import type { EstadoDaVoz } from '../../../compartilhado/api'
import { AvisosDaChamada } from './avisos'
import { Chamada, type EstadoDaChamada, type SalaAberta } from './chamada'
import { ipOculto } from './ip'
import { DO_COMPUTADOR, type EscolhasDaTela } from './qualidade'
import { tocarAviso } from './sons'
import { t } from '../../../compartilhado/idioma'

interface Voz extends EstadoDaVoz {
  chamada: Chamada
  estado: EstadoDaChamada
  /** As qualidades com que este aparelho transmite a tela. */
  escolhas: EscolhasDaTela
  /** Amigo que está ligando agora. */
  ligando: string | null
  /** Abre a escolha do que transmitir. */
  escolherTela(): void
  /** De quem é a transmissão na janelinha que fica por cima dos outros programas. */
  janelinha: string | null
  /** Abre a janelinha, ou a fecha. Falta onde o sistema não tem uma. */
  alternarJanelinha?: (pessoa: string) => void
  atender(amigo: string, nome: string): void
  recusar(amigo: string): void
}

const Contexto = createContext<Voz | null>(null)

interface Props {
  aoFalhar: (erro: string) => void
  aoMudarSala?: (sala: SalaAberta | null) => Promise<void> | void
  /** Escolhe a tela e começa a transmitir, do jeito de cada aparelho. */
  Transmitir: ComponentType<{ aoFechar: () => void; aoFalhar: (erro: string) => void }>
  escolhas?: EscolhasDaTela
  janelinhaDoSistema?: JanelinhaDoSistema
  children: ReactNode
}

/** Guarda a chamada enquanto o aplicativo está aberto, para ela continuar ao trocar de tela. */
export function ProvedorDaVoz({ aoFalhar, aoMudarSala, Transmitir, escolhas = DO_COMPUTADOR, janelinhaDoSistema, children }: Props) {
  const avisos = useRef({ aoFalhar, aoMudarSala })
  avisos.current = { aoFalhar, aoMudarSala }
  const chamada = useMemo(
    () =>
      new Chamada({
        api: window.kymera.voz,
        ocultarIp: ipOculto,
        qualidade: escolhas.padrao,
        aoFalhar: (erro) => avisos.current.aoFalhar(erro),
        aoMudarSala: (sala) => avisos.current.aoMudarSala?.(sala)
      }),
    []
  )
  const estado = useSyncExternalStore(chamada.ouvir, chamada.ver)
  const [voz, setVoz] = useState<EstadoDaVoz>({ disponivel: false, chamadas: [] })
  /** A entrada do amigo em cada chamada recusada, para o telefone não tocar de novo por ela. */
  const [recusadas, setRecusadas] = useState<Record<string, number>>({})

  const [escolhendo, setEscolhendo] = useState(false)

  const entradaDo = (amigo: string) =>
    voz.chamadas.find((c) => c.amigo === amigo)?.pessoas.find((p) => p.id === amigo)?.entrou ?? 0
  const silenciar = (amigo: string) => setRecusadas((r) => ({ ...r, [amigo]: entradaDo(amigo) }))
  const aoRecusar = useRef(silenciar)
  aoRecusar.current = silenciar

  useEffect(() => {
    const pararEstado = window.kymera.aoMudarVoz(setVoz)
    const pararAvisos = window.kymera.aoAvisarVoz((aviso) => {
      chamada.receberAviso(aviso)
      if (aviso.tipo === 'recusei') aoRecusar.current(aviso.amigo)
    })
    void window.kymera.voz.ver().then(setVoz)
    // Quem desligou o som da chamada também não ouve os avisos dela.
    const sons = new AvisosDaChamada((aviso) => chamada.ver().surdo || tocarAviso(aviso))
    const pararSons = chamada.ouvir(() => sons.receber(chamada.ver()))
    return () => {
      pararEstado()
      pararAvisos()
      pararSons()
      sons.parar()
      void chamada.sair()
    }
  }, [chamada])

  const ligando =
    voz.chamadas.find(
      ({ amigo, pessoas }) =>
        pessoas.some((p) => p.id === amigo) && !pessoas.some((p) => p.eu) && recusadas[amigo] !== entradaDo(amigo)
    )?.amigo ?? null

  const janela = useJanelinha(estado, aoFalhar, janelinhaDoSistema)
  const valor: Voz = {
    ...voz,
    chamada,
    estado,
    escolhas,
    // Quem está entrando ainda não aparece na lista.
    ligando: ligando !== null && chamada.estaEm({ amigo: ligando }) ? null : ligando,
    escolherTela: () => setEscolhendo(true),
    ...janela,
    atender: (amigo, nome) => void chamada.entrar({ onde: { amigo }, nome }),
    recusar: (amigo) => {
      silenciar(amigo)
      void window.kymera.voz.recusar(amigo)
    }
  }
  return (
    <Contexto value={valor}>
      {children}
      {escolhendo && estado.situacao === 'conectada' && <Transmitir aoFechar={() => setEscolhendo(false)} aoFalhar={aoFalhar} />}
    </Contexto>
  )
}

/** A janelinha do sistema, onde o navegador não tem a própria. Quem usa desenha o que ela mostra. */
export interface JanelinhaDoSistema {
  abrir(tamanho: { largura: number; altura: number }): Promise<void>
  aoFechar(avisar: () => void): () => void
}

/** Uma transmissão em uma janela pequena, que continua à vista fora do Kymera e nas outras telas dele. */
function useJanelinha({ telas }: EstadoDaChamada, aoFalhar: (erro: string) => void, doSistema?: JanelinhaDoSistema) {
  const [janelinha, setJanelinha] = useState<string | null>(null)
  const video = useRef<HTMLVideoElement | null>(null)
  const imagem = janelinha === null ? null : (telas.get(janelinha) ?? null)
  useEffect(() => doSistema?.aoFechar(() => setJanelinha(null)), [doSistema])
  useEffect(() => {
    if (janelinha === null || doSistema) return
    if (imagem) {
      if (video.current && video.current.srcObject !== imagem) video.current.srcObject = imagem
    } else if (document.pictureInPictureElement) void document.exitPictureInPicture()
  }, [janelinha, imagem, doSistema])
  if (!doSistema && !document.pictureInPictureEnabled) return { janelinha }

  const abrirNoSistema = async (pessoa: string, sistema: JanelinhaDoSistema) => {
    const { width = 16, height = 9 } = telas.get(pessoa)?.getVideoTracks()[0]?.getSettings() ?? {}
    setJanelinha(pessoa)
    await sistema.abrir({ largura: width, altura: height }).catch((erro) => {
      setJanelinha(null)
      throw erro
    })
  }
  const alternar = async (pessoa: string) => {
    if (doSistema) return abrirNoSistema(pessoa, doSistema)
    if (document.pictureInPictureElement) await document.exitPictureInPicture()
    if (janelinha === pessoa) return
    const novo = document.createElement('video')
    novo.muted = true
    novo.srcObject = telas.get(pessoa) ?? null
    novo.addEventListener('leavepictureinpicture', () => {
      setJanelinha((aberta) => (video.current === novo ? null : aberta))
      novo.srcObject = null
    })
    await novo.play()
    await novo.requestPictureInPicture()
    video.current = novo
    setJanelinha(pessoa)
  }
  return {
    janelinha,
    alternarJanelinha: (pessoa: string) =>
      void alternar(pessoa).catch((erro) => {
        console.error('Janela por cima:', erro)
        aoFalhar(t('Não foi possível abrir a janela por cima dos outros programas.'))
      })
  }
}

export function useVoz(): Voz {
  const voz = useContext(Contexto)
  if (!voz) throw new Error('Falta o ProvedorDaVoz.')
  return voz
}
