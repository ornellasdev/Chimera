import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode } from 'react'
import type { EstadoDaVoz } from '../../../compartilhado/api'
import { Chamada, type EstadoDaChamada, type SalaAberta } from './chamada'
import { ipOculto } from './ip'
import { DO_COMPUTADOR, type EscolhasDaTela } from './qualidade'

interface Voz extends EstadoDaVoz {
  chamada: Chamada
  estado: EstadoDaChamada
  /** As qualidades com que este aparelho transmite a tela. */
  escolhas: EscolhasDaTela
  /** Amigo que está ligando agora. */
  ligando: string | null
  /** Abre a escolha do que transmitir. */
  escolherTela(): void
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
  children: ReactNode
}

/** Guarda a chamada enquanto o aplicativo está aberto, para ela continuar ao trocar de tela. */
export function ProvedorDaVoz({ aoFalhar, aoMudarSala, Transmitir, escolhas = DO_COMPUTADOR, children }: Props) {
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
    return () => {
      pararEstado()
      pararAvisos()
      void chamada.sair()
    }
  }, [chamada])

  const ligando =
    voz.chamadas.find(
      ({ amigo, pessoas }) =>
        pessoas.some((p) => p.id === amigo) && !pessoas.some((p) => p.eu) && recusadas[amigo] !== entradaDo(amigo)
    )?.amigo ?? null

  const valor: Voz = {
    ...voz,
    chamada,
    estado,
    escolhas,
    // Quem está entrando ainda não aparece na lista.
    ligando: ligando !== null && chamada.estaEm({ amigo: ligando }) ? null : ligando,
    escolherTela: () => setEscolhendo(true),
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

export function useVoz(): Voz {
  const voz = useContext(Contexto)
  if (!voz) throw new Error('Falta o ProvedorDaVoz.')
  return voz
}
