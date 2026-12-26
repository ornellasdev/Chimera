import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import type { AtualizacaoNaTela } from '../../compartilhado/api'
import { useVoz } from './voz/contexto'

export interface JanelaDaAtualizacao {
  /** O que falta fazer com a versão nova, ou `null` sem uma. */
  etapa: 'baixar' | 'instalar' | null
  aberta: boolean
  abrir(): void
  fechar(): void
  /** Quem usou o botão do topo não precisa da janela no fim do download. */
  dispensar(): void
}

/** Decide quando a janela da versão nova aparece. */
export function useJanelaDaAtualizacao(atualizacao: AtualizacaoNaTela | null): JanelaDaAtualizacao {
  const { estado, versao = null, avisar = false } = atualizacao ?? {}
  /** Versão que a pessoa pediu para ver. */
  const [pedida, setPedida] = useState<string | null>(null)
  /** Etapa que a pessoa deixou para depois. Quando o download termina, há um aviso novo. */
  const [adiada, setAdiada] = useState<string | null>(null)
  const [dispensada, setDispensada] = useState(false)

  const etapa =
    estado === 'disponivel' || estado === 'baixando'
      ? 'baixar'
      : estado === 'pronta' || estado === 'instalando'
        ? 'instalar'
        : null
  const aviso = etapa && `${etapa} ${versao}`
  const sozinha = etapa === 'instalar' ? !dispensada : avisar
  return {
    etapa,
    aberta: aviso !== null && aviso !== adiada && (pedida === versao || sozinha),
    abrir: () => {
      setPedida(versao)
      setAdiada(null)
      setDispensada(false)
    },
    fechar: () => {
      setPedida(null)
      setAdiada(aviso)
    },
    dispensar: () => setDispensada(true)
  }
}

interface Atualizar {
  atualizacao: AtualizacaoNaTela
  /** O que a instalação interromperia agora. */
  interrompe: 'jogo' | 'chamada' | null
  /** Baixa, se falta, e instala. */
  atualizar(): Promise<void>
}

const Contexto = createContext<Atualizar | null>(null)

/** `null` sem uma versão nova ou fora da conta. */
export const useAtualizar = () => useContext(Contexto)

interface Props {
  atualizacao: AtualizacaoNaTela | null
  janela: JanelaDaAtualizacao
  jogoAberto: boolean
  aoFalhar: (erro: string) => void
  children: ReactNode
}

/** Guarda a atualização de um clique, que continua quando a pessoa troca de tela. */
export function ProvedorDaAtualizacao({ atualizacao, janela, jogoAberto, aoFalhar, children }: Props) {
  const { estado } = useVoz()
  const interrompe = jogoAberto ? 'jogo' : estado.sala ? 'chamada' : null
  // O download demora, e vale o que está aberto quando ele termina.
  const agora = useRef(interrompe)
  agora.current = interrompe

  const atualizar = async () => {
    janela.dispensar()
    const baixou = await window.kymera.baixarAtualizacao()
    if (!baixou.ok) return aoFalhar(baixou.erro)
    if (agora.current) return janela.abrir()
    const instalou = await window.kymera.instalarAtualizacao()
    if (!instalou.ok) aoFalhar(instalou.erro)
  }

  return (
    <Contexto.Provider value={atualizacao && janela.etapa ? { atualizacao, interrompe, atualizar } : null}>
      {children}
    </Contexto.Provider>
  )
}
