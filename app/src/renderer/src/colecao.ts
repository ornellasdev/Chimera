import { useEffect, useMemo, useState } from 'react'
import type { ConquistaFeita, JogoNaTela } from '../../compartilhado/api'

export interface ConquistaComJogo extends Omit<ConquistaFeita, 'jogo'> {
  jogo: JogoDaConquista
}

/** Um jogo da biblioteca ou, no RetroAchievements, um que só está no site. */
export type JogoDaConquista = Pick<JogoNaTela, 'id' | 'nome' | 'capa'>

/** Conquistas feitas nos jogos da biblioteca e em todos os do RetroAchievements. */
export function useColecao(jogos: JogoNaTela[] | null): ConquistaComJogo[] {
  const [colecao, setColecao] = useState<ConquistaFeita[]>([])
  useEffect(() => {
    const cancelar = window.kymera.aoMudarColecao(setColecao)
    void window.kymera.verColecao().then(setColecao)
    return cancelar
  }, [])
  return useMemo(() => {
    const porId = new Map(jogos?.map((j) => [j.id, j]))
    return colecao.flatMap((c) => {
      const jogo = porId.get(c.jogo) ?? (c.deFora && { id: c.jogo, ...c.deFora })
      return jogo ? [{ ...c, jogo }] : []
    })
  }, [colecao, jogos])
}

/** As que ainda não têm a raridade ficam no fim. */
export const maisRaras = (colecao: ConquistaComJogo[]) =>
  [...colecao].sort((a, b) => (a.raridade ?? 101) - (b.raridade ?? 101))

export const maisNovas = (colecao: ConquistaComJogo[]) =>
  [...colecao].sort((a, b) => (b.feitaEm ?? '').localeCompare(a.feitaEm ?? ''))

/** Para a vitrine: a mais rara de cada jogo, para um jogo só não ocupar tudo. */
export function vitrine(colecao: ConquistaComJogo[]): ConquistaComJogo[] {
  const vistos = new Set<string>()
  return maisRaras(colecao).filter(({ jogo }) => !vistos.has(jogo.id) && vistos.add(jogo.id))
}

export interface Atividade {
  /** Dia no fuso da pessoa, como AAAA-MM-DD. */
  dia: string
  jogo: JogoDaConquista
  conquistas: ConquistaComJogo[]
}

const diaLocal = (iso: string) => new Date(iso).toLocaleDateString('sv-SE')

/** O que aconteceu em cada dia: conquistas feitas e a última vez em cada jogo. */
export function atividades(jogos: JogoNaTela[], colecao: ConquistaComJogo[]): Atividade[] {
  const grupos = new Map<string, Atividade>()
  const grupo = (iso: string, jogo: JogoDaConquista) => {
    const dia = diaLocal(iso)
    const chave = `${dia} ${jogo.id}`
    const atual = grupos.get(chave) ?? { dia, jogo, conquistas: [] }
    grupos.set(chave, atual)
    return atual
  }
  for (const jogo of jogos) if (jogo.ultimaVez) grupo(jogo.ultimaVez, jogo)
  for (const c of colecao) if (c.feitaEm) grupo(c.feitaEm, c.jogo).conquistas.push(c)
  return [...grupos.values()].sort((a, b) => b.dia.localeCompare(a.dia))
}
