// Testa a atualização no aplicativo empacotado. Uso: node testes/atualizar-app.mjs <executável> [pasta das capturas]
// Um servidor de mentira oferece a versão 99.0.0, e um pkexec de mentira faz o papel do pedido de senha.
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright-core'

const [executavel, capturas] = process.argv.slice(2)
const pasta = mkdtempSync(join(tmpdir(), 'kymera-atualizar-'))
const dados = join(pasta, 'dados')
const bin = join(pasta, 'bin')
const pedido = join(pasta, 'pedido.txt')
for (const p of [dados, bin]) mkdirSync(p)

writeFileSync(join(bin, 'pkexec'), `#!/bin/sh\nprintf '%s\\n' "$@" > '${pedido}'\nexit 126\n`)
chmodSync(join(bin, 'pkexec'), 0o755)

const pacote = randomBytes(3_000_000)
const nome = 'Kymera-Launcher-99.0.0-x86_64.pkg.tar.zst'
const sha512 = createHash('sha512').update(pacote).digest('base64')
const versao = `version: 99.0.0
files:
  - url: ${nome}
    sha512: ${sha512}
    size: ${pacote.length}
path: ${nome}
sha512: ${sha512}
releaseNotes: |
  # 99.0.0

  - Novidade de mentira
releaseDate: '2026-12-23T00:00:00.000Z'
`
const servidor = createServer((req, res) => {
  const caminho = new URL(req.url, 'http://localhost').pathname
  if (caminho === '/latest-linux.yml') res.end(versao)
  else if (caminho === `/${nome}`) res.end(pacote)
  else res.writeHead(404).end()
})
await new Promise((pronto) => servidor.listen(0, '127.0.0.1', pronto))

// Quem já usava o Kymera tem este arquivo, então vê as novidades.
writeFileSync(join(dados, 'janela.json'), '{}')
const args = [`--user-data-dir=${dados}`, '--lang=pt-BR']
if (process.env.KYMERA_SEM_SANDBOX) args.push('--no-sandbox')
const app = await _electron.launch({
  executablePath: executavel,
  args,
  env: {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    XDG_CACHE_HOME: join(pasta, 'cache'),
    KYMERA_PASTA_STEAM: join(pasta, 'sem-steam'),
    KYMERA_SERVIDOR: '',
    KYMERA_ATUALIZACOES: `http://127.0.0.1:${servidor.address().port}`
  }
})
try {
  const pagina = await app.firstWindow()
  pagina.setDefaultTimeout(15_000)
  const foto = async (nome) => {
    if (capturas) await pagina.screenshot({ path: join(capturas, `${nome}.png`) })
  }
  const botao = (nome) => pagina.getByRole('button', { name: nome, exact: true })
  const dialogo = (nome) => pagina.getByRole('dialog', { name: nome })

  await dialogo(/^Novidades da versão \d/).waitFor()
  await foto('novidades')
  await botao('Entendi').click()
  assert.ok(readFileSync(join(dados, 'novidades.json'), 'utf8').includes('vista'))

  await dialogo('Kymera 99.0.0 disponível').waitFor()
  await pagina.getByText('Novidade de mentira').waitFor()
  await foto('disponivel')
  await botao('Depois').click()
  await botao('Configurações').click()
  await pagina.getByRole('button', { name: /^Sobre e atualizações/ }).click()
  await pagina.getByText('Há uma versão nova.').waitFor()
  await foto('configuracoes-nova')
  await botao('Ver atualização').click()
  await botao('Baixar atualização').click()

  await dialogo('Kymera 99.0.0 pronto para instalar').waitFor()
  await foto('pronta')
  await botao('Reiniciar e instalar').click()
  await pagina.getByText('A senha não foi informada. Nada mudou.').waitFor()
  await foto('sem-senha')
  const [programa, opcao, confirmar, arquivo] = readFileSync(pedido, 'utf8').trim().split('\n')
  assert.deepEqual([programa, opcao, confirmar], ['pacman', '-U', '--noconfirm'])
  assert.ok(readFileSync(arquivo).equals(pacote))
  console.log('A atualização foi avisada, baixada, conferida e entregue ao pacman.')
} finally {
  await app.close()
  servidor.close()
}
