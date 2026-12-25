// Abre o aplicativo em inglês, passa pelas telas principais e acusa o que ficou em português.
// Uso: node testes/abrir-em-ingles.mjs [executável] [pasta das capturas]
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright-core'
import { acharPortugues, lerTela } from './em-portugues.mjs'
import { desenharImagem } from './paginas-de-mentira.mjs'
import { criarServidor } from './servidor-de-mentira.mjs'
import { criarSteam } from './steam-de-mentira.mjs'

const [executavel, capturas] = process.argv.slice(2)
const pasta = realpathSync.native(mkdtempSync(join(tmpdir(), 'kymera-')))
const dados = join(pasta, 'dados')
const args = [`--user-data-dir=${dados}`, '--lang=en-US']
if (process.env.KYMERA_SEM_SANDBOX) args.push('--no-sandbox')
const servidor = await criarServidor()
const env = {
  ...process.env,
  KYMERA_PASTA_STEAM: criarSteam(pasta),
  KYMERA_PASTA_EPIC: join(pasta, 'sem-epic'),
  KYMERA_REGISTRO_GOG: join(pasta, 'sem-gog.reg'),
  KYMERA_SERVIDOR: servidor.endereco,
  KYMERA_ATUALIZACOES: ''
}
const app = await _electron.launch(executavel ? { executablePath: executavel, args, env } : { args: ['.', ...args], env })
const pagina = await app.firstWindow()
pagina.setDefaultTimeout(15_000)
await pagina.setViewportSize({ width: 1280, height: 800 })

const botao = (nome) => pagina.getByRole('button', { name: nome, exact: true })
const titulo = (nome) => pagina.getByRole('heading', { level: 1, name: nome }).waitFor()

const conferir = async (nome) => {
  await pagina.waitForTimeout(400)
  if (capturas) await pagina.screenshot({ path: join(capturas, `en-${nome}.png`) })
  const textos = await lerTela(pagina)
  if (process.env.KYMERA_VER_TEXTOS) console.log(`## ${nome}\n${textos.join('\n')}`)
  assert.deepEqual(acharPortugues(textos), [], `em português na tela "${nome}"`)
}

try {
  // Quem instala agora em um computador em inglês já começa em inglês.
  await titulo('Your games and your friends, together.')
  assert.equal(await pagina.locator('html').getAttribute('lang'), 'en-US')
  await conferir('entrada')
  await botao('Português (Brasil)').click()
  await titulo('Seus jogos e seus amigos, juntos.')
  assert.deepEqual(JSON.parse(readFileSync(join(dados, 'idioma.json'), 'utf8')), { idioma: 'pt' })
  await botao('English').click()
  await titulo('Your games and your friends, together.')

  await app.evaluate(({ shell, net }, { origem, imagem }) => {
    shell.openExternal = async (endereco) => {
      if (endereco.startsWith('http')) void fetch(endereco)
    }
    const buscar = net.fetch
    globalThis.linguas = new Set()
    net.fetch = (url, opcoes) => {
      const endereco = String(url)
      if (endereco.includes('steamstatic.com/')) {
        return Promise.resolve(new Response(imagem, { headers: { 'Content-Type': 'image/svg+xml' } }))
      }
      if (!endereco.startsWith('https://api.steampowered.com/')) return buscar.call(net, url, opcoes)
      for (const [, lingua] of decodeURIComponent(endereco).matchAll(/"?language"?[=:]"?(\w+)/g)) globalThis.linguas.add(lingua)
      if (endereco.includes('GetGameAchievements')) return Promise.resolve(Response.json({ response: { achievements: [] } }))
      return buscar.call(net, endereco.replace('https://api.steampowered.com', `${origem}/steam`), opcoes)
    }
  }, { origem: new URL(servidor.endereco).origin, imagem: desenharImagem('farol') })
  await botao('Sign in with Steam').click()
  await botao('Profile').click()
  await titulo('Ana')
  await conferir('perfil')
  await botao('View Farol').first().click()
  await titulo('Farol')
  const partes = pagina.getByRole('navigation', { name: 'Page sections' })
  for (const parte of await partes.getByRole('button').allTextContents()) {
    await partes.getByRole('button', { name: parte, exact: true }).click()
    await conferir(`jogo-${parte.toLowerCase()}`)
  }
  for (const tela of ['Home', 'Library', 'Social', 'Achievements', 'Saves']) {
    await botao(tela).first().click()
    await conferir(tela.toLowerCase())
  }
  await botao('Library').click()
  await botao('Add game').click()
  await conferir('adicionar-jogo')
  await botao('Close').click()
  await pagina.getByTitle('Chat with Bia').click()
  await conferir('conversa')
  await pagina.keyboard.press('Escape')
  await botao('Account menu').click()
  await conferir('menu-da-conta')
  await botao('Administration').click()
  await conferir('administracao')
  await pagina.getByRole('radio', { name: 'Reports' }).click()
  await conferir('denuncias')

  await pagina.getByRole('complementary', { name: 'Servers' }).getByRole('button', { name: 'Add server', exact: true }).click()
  const adicionar = pagina.getByRole('dialog', { name: 'Add server' })
  await conferir('adicionar-servidor')
  await adicionar.getByText('Use invite').click()
  await adicionar.getByLabel('Invite code or link').fill('XXXX-9999')
  // O servidor do Kymera também responde em português.
  await adicionar.getByText("That invite doesn't exist").waitFor()
  await adicionar.getByLabel('Invite code or link').fill('https://kymera.ornsoft.com.br/convite/TAVE2345')
  await adicionar.getByText('Taverna do Farol').waitFor()
  await conferir('convite')
  await adicionar.getByRole('button', { name: 'Join', exact: true }).click()
  await pagina.getByText('Vou levar a lanterna.').waitFor()
  await conferir('servidor')

  await botao('Settings').click()
  const categorias = pagina.getByRole('navigation', { name: 'Settings categories' })
  for (const nome of ['Data and privacy', 'Blocks and reports', 'Activity', 'Voice and video', 'Overlay', 'About and updates', 'Language', 'Account']) {
    await categorias.getByRole('button', { name: nome, exact: true }).click()
    await conferir(`configuracoes-${nome.toLowerCase().replaceAll(' ', '-')}`)
  }
  // A lista acha a parte da página pelo título, que também muda de idioma.
  await categorias.getByRole('button', { name: 'Delete account', exact: true }).click()
  await botao('Delete my account').waitFor()
  await categorias.getByRole('button', { name: 'About and updates', exact: true }).click()
  await botao("What's new and history").click()
  await conferir('novidades')
  await pagina.keyboard.press('Escape')

  // Os erros saem do processo principal em português.
  const recusado = await pagina.evaluate(() => window.kymera.adicionarJogo('x', '/bin/sh'))
  assert.equal(recusado.erro, 'Choose the game file.')
  assert.deepEqual(await app.evaluate(() => [...globalThis.linguas]), ['english'])

  await categorias.getByRole('button', { name: 'Language', exact: true }).click()
  await pagina.getByRole('radio', { name: 'Português (Brasil)' }).click()
  await botao('Configurações').click()
  await pagina.getByRole('navigation', { name: 'Categorias das configurações' }).waitFor()
  console.log('O Kymera funciona em inglês e volta ao português.')
} finally {
  await app.close()
  servidor.fechar()
  rmSync(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
