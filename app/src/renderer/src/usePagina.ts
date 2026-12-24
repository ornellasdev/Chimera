import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { AlertaNaTela, OfertaNaTela, PaginaNaTela } from '../../compartilhado/api'

const INTERVALO_DOS_ALERTAS_MS = 6 * 60 * 60_000

export interface EstadoDaPagina {
  /** `undefined` enquanto carrega, e `null` se a loja da Steam não tiver o jogo. */
  pagina: PaginaNaTela | null | undefined
  /** Preços de fora da Steam. É `null` se o servidor não tiver de onde tirá-los. */
  ofertas: OfertaNaTela[] | null | undefined
  erro: string | null
  erroDasOfertas: string | null
  tentar: () => void
}

/** Recebe o id de um jogo da biblioteca ou o número de um jogo da loja da Steam. */
export function usePagina(jogo: string | null, appId: string | null): EstadoDaPagina {
  const [tentativa, setTentativa] = useState(0)
  const [pagina, setPagina] = useState<PaginaNaTela | null | undefined>()
  const [ofertas, setOfertas] = useState<OfertaNaTela[] | null | undefined>()
  const [erro, setErro] = useState<string | null>(null)
  const [erroDasOfertas, setErroDasOfertas] = useState<string | null>(null)

  useEffect(() => {
    let atual = true
    setErro(null)
    setErroDasOfertas(null)
    const api = window.kymera.pagina
    void (async () => {
      const vista = jogo !== null ? await api.ver(jogo) : await api.verDaLoja(appId!)
      if (!atual) return
      if (!vista.ok) return setErro(vista.erro)
      setPagina(vista.pagina)
      if (!vista.pagina) return
      const precos = await api.outrasLojas(vista.pagina.appId)
      if (!atual) return
      if (precos.ok) setOfertas(precos.ofertas)
      else setErroDasOfertas(precos.erro)
    })()
    return () => {
      atual = false
    }
  }, [jogo, appId, tentativa])

  return { pagina, ofertas, erro, erroDasOfertas, tentar: useCallback(() => setTentativa((t) => t + 1), []) }
}

export interface Alertas {
  /** `null` até a primeira resposta do servidor. */
  alertas: AlertaNaTela[] | null
  atualizar: () => Promise<void>
}

/** Os alertas de preço só são conferidos com o Kymera aberto. */
export function useAlertasDaConta(entrou: boolean): Alertas {
  const [alertas, setAlertas] = useState<AlertaNaTela[] | null>(null)
  const atualizar = useCallback(async () => {
    const resposta = await window.kymera.pagina.verAlertas()
    if (resposta.ok) setAlertas(resposta.alertas)
  }, [])
  useEffect(() => {
    if (!entrou) return
    void atualizar()
    const intervalo = setInterval(() => void atualizar(), INTERVALO_DOS_ALERTAS_MS)
    return () => clearInterval(intervalo)
  }, [entrou, atualizar])
  return { alertas, atualizar }
}

export const ContextoDosAlertas = createContext<Alertas>({ alertas: null, atualizar: async () => {} })
export const useAlertas = () => useContext(ContextoDosAlertas)
