import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { escolherClara, procurarOndeGravou } from '../src/main/saves/aprender'

let casa: string
const DESDE = Date.now() - 60_000
beforeEach(() => void (casa = mkdtempSync(join(tmpdir(), 'aprender-'))))
afterEach(() => rmSync(casa, { recursive: true, force: true }))

const gravar = (caminho: string, antes = false) => {
  const arquivo = join(casa, caminho)
  mkdirSync(dirname(arquivo), { recursive: true })
  writeFileSync(arquivo, 'x')
  if (antes) utimesSync(arquivo, new Date(DESDE - 3_600_000), new Date(DESDE - 3_600_000))
}
const ver = async () => {
  const candidatas = await procurarOndeGravou({
    raizes: [join(casa, 'Documentos'), join(casa, 'Local')],
    doJogo: join(casa, 'Farol'),
    nomes: ['farolperdido'],
    desde: DESDE
  })
  return { pastas: candidatas.map((c) => c.pasta.slice(casa.length + 1).replaceAll('\\', '/')), clara: escolherClara(candidatas) }
}

it('acha a pasta do save pelo que o jogo gravou, e ignora o resto', async () => {
  gravar('Local/Farol Perdido/Saved/SaveGames/123/um.sav')
  gravar('Local/Farol Perdido/Saved/Logs/jogo.log')
  gravar('Local/Farol Perdido/Saved/Config/tela.ini')
  gravar('Local/Google/Chrome/save.sav')
  gravar('Documentos/carta.docx')
  gravar('Documentos/Outro Jogo/Saves/velho.sav', true)
  gravar('Farol/dados/cena.bin')
  const { pastas, clara } = await ver()
  expect(pastas).toEqual(['Local/Farol Perdido/Saved/SaveGames'])
  expect(clara).toBe(join(casa, 'Local', 'Farol Perdido', 'Saved', 'SaveGames'))
})

it('fica na dúvida entre duas pastas, ou se nada tem o nome do jogo', async () => {
  gravar('Documentos/Estúdio/Saves/um.sav')
  expect(await ver()).toEqual({ pastas: ['Documentos/Estúdio/Saves'], clara: null })
  gravar('Farol/saves/um.dat')
  gravar('Local/FarolPerdido/save1.dat')
  const { pastas, clara } = await ver()
  expect(pastas).toEqual(['Farol/saves', 'Local/FarolPerdido', 'Documentos/Estúdio/Saves'])
  expect(clara).toBeNull()
})
