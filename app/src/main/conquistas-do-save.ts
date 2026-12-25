import { readFile } from 'node:fs/promises'
import type { ArquivoDeSave } from './saves/arquivos'

/** Como um jogo anota no próprio save o que a pessoa já fez. */
interface LeitorDoSave {
  /** Diz se o arquivo interessa, pela chave dele. */
  serve(chave: string): boolean
  /** Nomes internos, na Steam, das conquistas que o arquivo prova. */
  ler(texto: string): string[]
}

/** Mais que isto não é um arquivo de anotações. */
const LIMITE_DE_BYTES = 20 * 1024 * 1024

const numero = (texto: string, campo: string) => Number(new RegExp(`<${campo}>(\\d+)</${campo}>`).exec(texto)?.[1] ?? 0)

const HABILIDADES = ['farmingLevel', 'fishingLevel', 'foragingLevel', 'miningLevel', 'combatLevel']

/**
 * O jogo guarda em `achievements` o número de cada conquista, o mesmo que ela tem na Steam. As que só existem na Steam
 * não ficam nessa lista, e aqui entram as que o resto do save prova.
 */
const stardewValley: LeitorDoSave = {
  // O resumo da fazenda, com tudo sobre quem joga. O arquivo inteiro também tem os outros jogadores.
  serve: (chave) => /\/SaveGameInfo$/i.test(chave),
  ler: (texto) => {
    const anotadas = /<achievements>(.*?)<\/achievements>/s.exec(texto)?.[1] ?? ''
    const niveis = HABILIDADES.map((h) => numero(texto, h))
    return [
      // A primeira é a única em que a Steam usa outro nome.
      ...[...anotadas.matchAll(/<int>(\d+)<\/int>/g)].map(([, n]) => (n === '0' ? 'a0' : n!)),
      ...(numero(texto, 'deepestMineLevel') >= 120 ? ['Achievement_TheBottom'] : []),
      ...(niveis.some((n) => n >= 10) ? ['Achievement_SingularTalent'] : []),
      ...(niveis.every((n) => n >= 10) ? ['Achievement_MasterOfTheFiveWays'] : [])
    ]
  }
}

/** Pelo número do jogo na Steam. Só entra um jogo em que o save foi estudado. */
const LEITORES: Record<string, LeitorDoSave> = { 413150: stardewValley }

/** Número na Steam do jogo dono do save, se o Kymera souber ler as conquistas nele. */
export function jogoComLeitor(chaveDoSave: string | null): string | null {
  const appId = /^steam:(\d+)$/.exec(chaveDoSave ?? '')?.[1]
  return appId && Object.hasOwn(LEITORES, appId) ? appId : null
}

/** O que os saves provam, juntando todos os da pessoa. `null` se ela ainda não tiver nenhum. */
export async function lerConquistasDoSave(appId: string, arquivos: ArquivoDeSave[]): Promise<Set<string> | null> {
  const leitor = LEITORES[appId]
  const uteis = arquivos.filter((a) => leitor?.serve(a.chave) && a.tamanho <= LIMITE_DE_BYTES)
  if (!leitor || uteis.length === 0) return null
  const textos = await Promise.all(uteis.map((a) => readFile(a.caminho, 'utf8')))
  return new Set(textos.flatMap((t) => leitor.ler(t)))
}
