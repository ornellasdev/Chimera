// Abre o aplicativo de verdade e confere as telas. Uso: node testes/abrir-app.mjs [executável] [pasta das capturas]
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright-core'

const [executavel, capturas] = process.argv.slice(2)
const dados = mkdtempSync(join(tmpdir(), 'chimera-'))
const args = [`--user-data-dir=${dados}`]
if (process.env.CHIMERA_SEM_SANDBOX) args.push('--no-sandbox')

const app = await _electron.launch(
  executavel ? { executablePath: executavel, args } : { args: ['.', ...args] }
)
try {
  const pagina = await app.firstWindow()
  const erros = []
  pagina.on('pageerror', (e) => erros.push(e.message))
  pagina.on('console', (m) => m.type() === 'error' && erros.push(m.text()))

  const titulo = (nome) => pagina.getByRole('heading', { level: 1, name: nome }).waitFor()
  const foto = async (nome) => {
    if (capturas) await pagina.screenshot({ path: join(capturas, `${nome}.png`) })
  }

  await titulo('Seus jogos, em um só lugar.')
  await foto('inicio')
  await pagina.getByRole('button', { name: 'Abrir biblioteca' }).click()
  await titulo('Minha biblioteca')
  await foto('biblioteca')
  await pagina.getByRole('button', { name: 'Perfil' }).click()
  await titulo('Perfil')
  await foto('perfil')
  await pagina.getByRole('button', { name: 'Configurações' }).click()
  await titulo('Configurações')
  await pagina.getByTestId('versao').filter({ hasText: /^\d+\.\d+\.\d+$/ }).waitFor()
  await foto('configuracoes')

  assert.equal(await pagina.evaluate(() => typeof window.require), 'undefined')
  assert.deepEqual(erros, [])
  console.log('Aplicativo abriu e as quatro telas funcionam.')
} finally {
  await app.close()
  rmSync(dados, { recursive: true, force: true })
}
