// Abre o aplicativo de verdade e usa as telas. Uso: node testes/abrir-app.mjs [executável] [pasta das capturas]
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32 } from 'node:zlib'
import { _electron } from 'playwright-core'
import { desenharGif, fazerPng, GIF_PEQUENO } from './anexos-de-mentira.mjs'
import { criarDrive } from './drive-de-mentira.mjs'
import { criarBattleNet, criarEpic, criarGog } from './lojas-de-mentira.mjs'
import { desenharImagem } from './paginas-de-mentira.mjs'
import { CHAVE, criarRetro } from './retro-de-mentira.mjs'
import { criarServidor } from './servidor-de-mentira.mjs'
import { criarSteam } from './steam-de-mentira.mjs'
import { mostrarVerificacao } from './verificacao-de-mentira.mjs'
import { escutar } from './porta-livre.mjs'

const [executavel, capturas] = process.argv.slice(2)
const windows = process.platform === 'win32'
const pasta = realpathSync.native(mkdtempSync(join(tmpdir(), 'kymera-')))
const args = [`--user-data-dir=${join(pasta, 'dados')}`, '--lang=pt-BR']
if (process.env.KYMERA_SEM_SANDBOX) args.push('--no-sandbox')

/** Jogo de mentira: no Linux fica aberto por 3 segundos; no Windows é o próprio Node, que fecha logo. */
const jogo = join(pasta, windows ? 'Jogo_de-Teste.exe' : 'Jogo_de-Teste.sh')
if (windows) copyFileSync(process.execPath, jogo)
else {
  writeFileSync(jogo, '#!/bin/sh\nsleep 3\n')
  chmodSync(jogo, 0o755)
}

const ZIP_DO_MOD = criarZip('noite.txt', 'clara')

const steam = criarSteam(pasta)
const servidor = await criarServidor()
const drive = await criarDrive()
const retro = criarRetro()
const siteDoRetro = createServer((pedido, resposta) => {
  const { status, corpo } = retro.responder(`http://127.0.0.1${pedido.url}`)
  resposta.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(corpo))
})
await escutar(siteDoRetro)
const env = {
  ...process.env,
  KYMERA_PASTA_STEAM: join(pasta, 'sem-steam'),
  KYMERA_PASTA_EPIC: join(pasta, 'sem-epic'),
  KYMERA_REGISTRO_GOG: join(pasta, 'sem-gog.reg'),
  KYMERA_REGISTRO_BATTLENET: join(pasta, 'sem-battlenet.reg'),
  KYMERA_SERVIDOR: '',
  KYMERA_DRIVE: drive.endereco,
  KYMERA_RETRO: `http://127.0.0.1:${siteDoRetro.address().port}`,
  KYMERA_ATUALIZACOES: ''
}

const erros = []
async function abrir() {
  const app = await _electron.launch(
    executavel ? { executablePath: executavel, args, env } : { args: ['.', ...args], env }
  )
  const pagina = await app.firstWindow()
  pagina.setDefaultTimeout(15_000)
  // A tela do Windows no GitHub é pequena, e janelas estreitas escondem a coluna de amigos.
  await pagina.setViewportSize({ width: 1280, height: 800 })
  pagina.on('pageerror', (e) => erros.push(e.message))
  pagina.on('console', (m) => {
    // Uma capa que falta não é um erro: o cartão mostra as iniciais.
    if (m.type() === 'error' && !m.location().url.startsWith('capa:')) erros.push(m.text())
  })
  return { app, pagina }
}
/** Um .zip com um arquivo só, sem compressão. */
function criarZip(nome, texto) {
  const dados = Buffer.from(texto)
  const comum = Buffer.alloc(26)
  comum.writeUInt16LE(20, 0)
  comum.writeUInt32LE(crc32(dados), 10)
  comum.writeUInt32LE(dados.length, 14)
  comum.writeUInt32LE(dados.length, 18)
  comum.writeUInt16LE(nome.length, 22)
  const local = Buffer.concat([Buffer.from('PK\x03\x04'), comum, Buffer.from(nome), dados])
  const central = Buffer.concat([Buffer.from('PK\x01\x02\x14\0'), comum, Buffer.alloc(14), Buffer.from(nome)])
  const fim = Buffer.alloc(22)
  fim.write('PK\x05\x06')
  fim.writeUInt16LE(1, 8)
  fim.writeUInt16LE(1, 10)
  fim.writeUInt32LE(central.length, 12)
  fim.writeUInt32LE(local.length, 16)
  return Buffer.concat([local, central, fim])
}
const titulo = (pagina, nome) => pagina.getByRole('heading', { level: 1, name: nome }).waitFor()
const botao = (pagina, nome) => pagina.getByRole('button', { name: nome, exact: true })
/** Renomear, ocultar e remover ficam na página do jogo. */
const abrirPagina = async (pagina, nome) => {
  await botao(pagina, `Ver ${nome}`).click()
  await titulo(pagina, nome)
}

/** As abas da página do Farol, menos as conquistas. Termina na visão geral. */
const usarPaginaDoJogo = async () => {
  const partes = pagina.getByRole('navigation', { name: 'Partes da página' })
  const aberto = () => app.evaluate(() => globalThis.enderecoAberto)
  const dialogo = pagina.getByRole('dialog')
  await pagina.getByText('Um farol, uma ilha').waitFor()
  await pagina.getByText('67% recomendam').waitFor()
  await pagina.getByRole('button', { name: /^GG\.deals.*Melhor preço.*139,90/ }).click()
  assert.equal(await aberto(), 'https://gg.deals/game/farol/')
  await foto('jogo-visao-geral')

  await botao(partes, 'Onde comprar').click()
  await pagina.getByText('Farol Edição Completa').waitFor()
  await botao(pagina, 'Ver oferta: Steam').click()
  assert.equal(await aberto(), 'steam://openurl/https://store.steampowered.com/app/100')
  await botao(pagina, 'Procurar: Xbox Store').click()
  assert.equal(await aberto(), 'https://www.xbox.com/pt-BR/search?q=Farol')
  await botao(pagina, 'Criar alerta').click()
  await dialogo.getByLabel('Avisar quando custar até').fill('200')
  await botao(dialogo, 'Criar alerta').click()
  await dialogo.getByText('Escolha um preço menor').waitFor()
  await dialogo.getByLabel('Avisar quando custar até').fill('99,90')
  await foto('jogo-alerta')
  await botao(dialogo, 'Criar alerta').click()
  await pagina.getByRole('button', { name: /^Alerta em R\$\s99,90/ }).waitFor()
  await foto('jogo-onde-comprar')

  await botao(partes, 'Análises').click()
  const analises = pagina.locator('.analises > li')
  await analises.nth(2).waitFor()
  assert.equal(await pagina.getByText('O faroleiro nunca existiu').count(), 0)
  await botao(pagina, 'Contém spoiler. Mostrar').click()
  await pagina.getByText('O faroleiro nunca existiu').waitFor()
  await analises.first().getByRole('button', { name: /^Útil/ }).click()
  await analises.first().getByText('43').waitFor()
  await botao(pagina, 'Escrever análise').click()
  await dialogo.getByLabel('O que você achou?').fill('Terminei em duas noites e já quero voltar.')
  await botao(dialogo, 'Publicar').click()
  await dialogo.getByText('Diga se você recomenda').waitFor()
  await botao(dialogo, 'Recomendo').click()
  await foto('jogo-escrever-analise')
  await botao(dialogo, 'Publicar').click()
  await pagina.getByText('(você)').waitFor()
  await foto('jogo-analises')
  await botao(pagina, 'Editar sua análise').click()
  await botao(dialogo, 'Não recomendo').click()
  await botao(dialogo, 'Salvar').click()
  await analises.first().getByText('Não recomenda').waitFor()
  await botao(analises.first(), 'Apagar a análise de Ana').click()
  await botao(dialogo, 'Apagar').click()
  await botao(pagina, 'Escrever análise').waitFor()
  await pagina.getByRole('button', { name: /^Steam 1\.250/ }).click()
  await pagina.getByText('A ilha parece viva').waitFor()
  await foto('jogo-analises-da-steam')

  await botao(partes, 'Mídia').click()
  await botao(pagina, 'Ampliar a captura 1').click()
  await pagina.keyboard.press('ArrowLeft')
  await dialogo.getByText('5 de 5').waitFor()
  await foto('jogo-captura')
  await pagina.keyboard.press('Escape')
  await dialogo.waitFor({ state: 'detached' })
  await foto('jogo-midia')

  await botao(partes, 'Mods').click()
  await pagina.getByText('Mapa em português').waitFor()
  mkdirSync(join(steam, 'steamapps/common/Jogo 100'), { recursive: true })
  const arquivo = join(pasta, 'Noite clara.zip')
  writeFileSync(arquivo, ZIP_DO_MOD)
  await app.evaluate(({ dialog }, caminho) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [caminho] })
  }, arquivo)
  await botao(pagina, 'Incluir um .zip').click()
  await dialogo.getByText('noite.txt').waitFor()
  await foto('jogo-incluir-mod')
  await botao(dialogo, 'Incluir no jogo').click()
  const usar = pagina.getByRole('switch', { name: 'Usar Noite clara' })
  await usar.waitFor()
  await foto('jogo-mods')
  await usar.click()
  await pagina.waitForFunction(() => document.querySelector('.mods-incluidos input:not(:checked):enabled'))
  await botao(pagina, 'Remover Noite clara').click()
  await botao(dialogo, 'Remover').click()
  await usar.waitFor({ state: 'detached' })
  await botao(partes, 'Visão geral').click()
}

/** O que a próxima janela do sistema devolve. */
const escolher = (caminho) =>
  app.evaluate(({ dialog }, escolhido) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [escolhido] })
  }, caminho)
/** Abre a janela "Adicionar jogo" em uma das formas. */
const adicionarPor = async (pagina, forma) => {
  await botao(pagina, 'Adicionar jogo').click()
  await pagina.getByRole('dialog', { name: 'Adicionar jogo' }).getByRole('button', { name: forma }).click()
}

/** Espera o aplicativo contar isto ao servidor por último. */
const esperarPresenca = async (...esperadas) => {
  const recebida = () => esperadas.some((esperada) => JSON.stringify(servidor.presencas.at(-1)) === JSON.stringify(esperada))
  for (let i = 0; i < 50; i++) {
    if (recebida()) return
    await new Promise((pronto) => setTimeout(pronto, 100))
  }
  assert.ok(recebida(), `presença recebida: ${JSON.stringify(servidor.presencas.at(-1))}`)
}

let { app, pagina } = await abrir()
const foto = async (nome) => {
  if (capturas) await pagina.screenshot({ path: join(capturas, `${nome}.png`) })
}
try {
  await titulo(pagina, 'Seus jogos, em um só lugar.')
  assert.equal(await pagina.title(), 'Kymera Launcher')
  await botao(pagina, 'Perfil').click()
  await titulo(pagina, 'Perfil')
  await botao(pagina, 'Configurações').click()
  await pagina.getByTestId('versao').filter({ hasText: /^\d+\.\d+\.\d+$/ }).waitFor()
  await foto('configuracoes')
  if (process.platform === 'linux') {
    await botao(pagina, 'Jogos no Linux').click()
    await pagina.getByText('Modo de desempenho').waitFor()
    await botao(pagina, 'Sobre e atualizações').click()
  }
  await botao(pagina, 'Novidades e histórico').click()
  await pagina.getByRole('heading', { name: /^Novidades da versão \d/ }).waitFor()
  await foto('novidades')
  await pagina.getByText('Versões anteriores').click()
  await pagina.getByRole('heading', { name: '0.18.0' }).waitFor()
  await foto('historico')
  await botao(pagina, 'Entendi').click()
  assert.equal(await pagina.evaluate(() => typeof window.require), 'undefined')

  // Um arquivo que não passou pela janela do sistema não pode entrar na biblioteca.
  const recusado = await pagina.evaluate(() => window.kymera.adicionarJogo('x', '/bin/sh'))
  assert.equal(recusado.ok, false)

  await botao(pagina, 'Biblioteca').click()
  await foto('biblioteca-vazia')
  await escolher(jogo)
  await botao(pagina, 'Adicionar jogo').click()
  await pagina.getByText('Use apenas arquivos que você tem autorização').waitFor()
  await foto('adicionar-jogo')
  await pagina.keyboard.press('Escape')
  await adicionarPor(pagina, 'Jogo do PC')
  await botao(pagina, 'Escolher arquivo').click()
  assert.equal(await pagina.getByRole('textbox', { name: 'Nome' }).inputValue(), 'Jogo de Teste')
  await foto('adicionar')
  await botao(pagina, 'Adicionar').click()
  await pagina.getByText('Nunca jogado', { exact: true }).waitFor()

  await adicionarPor(pagina, 'Jogo do PC')
  await botao(pagina, 'Escolher arquivo').click()
  await botao(pagina, 'Adicionar').click()
  await pagina.getByText('já está na biblioteca').waitFor()
  await pagina.keyboard.press('Escape')
  await pagina.getByRole('dialog').waitFor({ state: 'hidden' })

  const esperarOverlay = async (aberto) => {
    const mudou = () => app.windows().some((j) => j.url().endsWith('#fixo')) === aberto
    for (let i = 0; i < 25 && !mudou(); i++) await new Promise((pronto) => setTimeout(pronto, 100))
    assert.ok(mudou(), aberto ? 'o overlay não abriu com o jogo' : 'o overlay ficou depois do jogo')
  }
  await botao(pagina, 'Jogar Jogo de Teste').click()
  if (!windows) {
    await botao(pagina, 'Jogo de Teste está aberto').waitFor()
    // O overlay só existe enquanto o jogo está aberto.
    await esperarOverlay(true)
  }
  await pagina.getByText('Jogado hoje').waitFor()
  await foto('jogando')
  // No Windows, o Kymera espera para saber se o arquivo só abriu outro programa.
  await botao(pagina, 'Jogar Jogo de Teste').waitFor({ timeout: windows ? 40_000 : undefined })
  await esperarOverlay(false)

  await abrirPagina(pagina, 'Jogo de Teste')
  await botao(pagina, 'Renomear Jogo de Teste').click()
  await pagina.getByRole('textbox', { name: 'Nome' }).fill('Órbita')
  await botao(pagina, 'Salvar').click()
  await titulo(pagina, 'Órbita')
  await botao(pagina, 'Favoritar Órbita').click()
  await pagina.keyboard.press('Escape')
  await titulo(pagina, 'Minha biblioteca')
  await pagina.getByRole('button', { name: /^Favoritos/ }).click()
  // A busca leva para a biblioteca a partir de qualquer tela.
  await botao(pagina, 'Início').click()
  await pagina.getByLabel('Buscar jogos').fill('orb')
  await titulo(pagina, 'Minha biblioteca')
  await pagina.getByRole('heading', { name: 'Órbita' }).waitFor()

  // A biblioteca continua lá depois de fechar, e o último jogo vai para o início.
  await app.close()
  ;({ app, pagina } = await abrir())
  await titulo(pagina, 'Órbita')
  await foto('inicio')

  rmSync(jogo)
  await botao(pagina.locator('.destaque'), 'Jogar Órbita').click()
  await pagina.getByText('O jogo não foi encontrado').waitFor()
  await foto('erro')

  await botao(pagina, 'Biblioteca').click()
  await abrirPagina(pagina, 'Órbita')
  await botao(pagina, 'Remover Órbita').click()
  await foto('remover')
  await botao(pagina, 'Remover').click()
  await pagina.getByText('Sua biblioteca está vazia').waitFor()

  // Um jogo achado pela pasta.
  const pastaDaMare = join(pasta, 'Maré Alta')
  mkdirSync(join(pastaDaMare, 'ferramentas'), { recursive: true })
  const mare = join(pastaDaMare, windows ? 'MareAlta.exe' : 'MareAlta.sh')
  writeFileSync(mare, '#!/bin/sh\nsleep 1\n')
  writeFileSync(join(pastaDaMare, 'ferramentas', 'editor.exe'), 'x')
  await escolher(pastaDaMare)
  await adicionarPor(pagina, 'Jogo do PC')
  await botao(pagina, 'Escolher pasta').click()
  await pagina.getByText('Qual destes abre o jogo?').waitFor()
  await foto('adicionar-pasta')
  await pagina.getByRole('textbox', { name: 'Nome' }).fill('Maré')
  await botao(pagina, 'Adicionar').click()
  // O arquivo não tinha permissão para ser executado.
  if (!windows) {
    await botao(pagina, 'Jogar Maré').click()
    await botao(pagina, 'Maré está aberto').waitFor()
  }

  // Um arquivo aberto por outro programa, que anota o que recebeu.
  const rom = join(pasta, 'Vale_Perdido.sfc')
  const emulador = join(pasta, windows ? 'emulador.exe' : 'emulador')
  const anotado = join(pasta, 'recebido.txt')
  writeFileSync(rom, 'x')
  writeFileSync(emulador, `#!/bin/sh\nprintf '%s' "$*" > '${anotado}'\nsleep 1\n`)
  chmodSync(emulador, 0o755)
  await adicionarPor(pagina, 'Jogo do PC')
  await foto('adicionar-jogo-do-pc')
  await botao(pagina, 'Abrir com outro programa').click()
  await escolher(rom)
  await botao(pagina, 'Escolher: Arquivo').click()
  await escolher(emulador)
  await botao(pagina, 'Escolher outro').click()
  await pagina.getByRole('option', { name: 'emulador' }).waitFor({ state: 'attached' })
  await foto('adicionar-outro-programa')
  await botao(pagina, 'Adicionar').click()
  if (!windows) {
    await botao(pagina, 'Jogar Vale Perdido').click()
    await botao(pagina, 'Vale Perdido está aberto').waitFor()
    await botao(pagina, 'Jogar Vale Perdido').waitFor()
    assert.equal(readFileSync(anotado, 'utf8'), rom)
  }
  await pagina.getByRole('button', { name: /^Outro programa/ }).click()
  await pagina.getByRole('status').filter({ hasText: '1 resultado' }).waitFor()
  await pagina.getByRole('button', { name: /^Todos os jogos/ }).click()

  await foto('biblioteca-adicionados')
  for (const nome of ['Maré', 'Vale Perdido']) {
    await abrirPagina(pagina, nome)
    await botao(pagina, `Remover ${nome}`).click()
    await botao(pagina, 'Remover').click()
    await titulo(pagina, 'Minha biblioteca')
  }

  await adicionarPor(pagina, 'Importar de outro launcher')
  await pagina
    .getByText(windows ? 'Nenhum jogo da Steam, da Epic, da GOG ou do Battle.net' : 'A Steam não foi encontrada')
    .waitFor()
  await pagina.keyboard.press('Escape')

  await app.close()
  env.KYMERA_PASTA_STEAM = steam
  ;({ app, pagina } = await abrir())
  await botao(pagina, 'Biblioteca').click()
  await adicionarPor(pagina, 'Importar de outro launcher')
  await pagina.getByText('2 jogos na biblioteca').waitFor()
  await foto('importar')
  await botao(pagina, 'Concluir').click()
  await pagina.getByRole('heading', { name: 'Farol' }).waitFor()
  await pagina.getByText('2 jogos', { exact: true }).waitFor()
  await pagina.waitForFunction(() => document.querySelector('.capa img')?.naturalWidth === 1)
  await foto('steam')

  await app.evaluate(({ shell }) => {
    shell.openExternal = async (endereco) => void (globalThis.enderecoAberto = endereco)
  })
  await botao(pagina, 'Jogar Dunas "II"').click()
  await pagina.getByText('Jogado hoje').waitFor()
  assert.equal(await app.evaluate(() => globalThis.enderecoAberto), 'steam://rungameid/200')

  await abrirPagina(pagina, 'Farol')
  await pagina.waitForFunction(() => document.querySelector('.arte img')?.naturalWidth === 1)
  await foto('jogo')
  await botao(pagina, 'Criar partida').click()
  const daPagina = pagina.getByRole('dialog', { name: 'Criar partida' })
  assert.equal(await daPagina.getByLabel('Jogo', { exact: true }).inputValue(), 'Farol')
  await botao(daPagina, 'Cancelar').click()
  await botao(pagina, 'Ocultar Farol').click()
  await foto('ocultar')
  await botao(pagina, 'Ocultar').click()
  await pagina.getByText('1 jogo', { exact: true }).waitFor()

  await app.close()
  ;({ app, pagina } = await abrir())
  await titulo(pagina, 'Dunas "II"')
  await foto('inicio-steam')
  await botao(pagina, 'Biblioteca').click()
  await pagina.getByText('1 jogo', { exact: true }).waitFor()
  await adicionarPor(pagina, 'Importar de outro launcher')
  await botao(pagina, 'Concluir').click()
  await pagina.getByRole('heading', { name: 'Farol' }).waitFor()

  // Sem um servidor configurado, o login não aparece.
  await botao(pagina, 'Perfil').click()
  await pagina.getByText('chega em uma próxima versão').waitFor()

  await app.close()
  env.KYMERA_SERVIDOR = servidor.endereco
  ;({ app, pagina } = await abrir())
  // Sem conta, só a tela de login. Os jogos deste computador ficam guardados.
  const soLogin = async () => {
    await titulo(pagina, 'Seus jogos e seus amigos, juntos.')
    assert.equal(await pagina.locator('nav, header, aside').count(), 0)
    assert.deepEqual(await pagina.evaluate(() => window.kymera.listarJogos()), [])
  }
  await soLogin()
  await app.evaluate(({ shell }) => {
    shell.openExternal = async () => {}
  })
  await botao(pagina, 'Entrar com a Steam').click()
  await foto('entrando')
  await botao(pagina, 'Cancelar').click()
  await app.evaluate(({ shell }) => {
    shell.openExternal = async (endereco) => {
      globalThis.enderecoAberto = endereco
      if (endereco.startsWith('http')) void fetch(endereco)
    }
  })
  // Com a Steam parada, as conquistas aparecem sem a raridade.
  await app.evaluate(({ net }, { origem, imagem }) => {
    const buscar = net.fetch
    const desenhar = (desenho) => new Response(desenho, { headers: { 'Content-Type': 'image/svg+xml' } })
    net.fetch = (url, opcoes) => {
      // O endereço atual dos ícones das conquistas.
      if (String(url) === 'https://shared.akamai.steamstatic.com/community_assets/images/apps/100/icone.jpg') {
        const desenho = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#c86"/></svg>'
        return Promise.resolve(desenhar(desenho))
      }
      if (String(url).startsWith('https://media.retroachievements.org/')) return Promise.resolve(desenhar(imagem))
      if (String(url).includes('/store_item_assets/')) return Promise.resolve(desenhar(imagem))
      if (String(url).startsWith('https://api.steampowered.com/') && !String(url).includes('GetGameAchievements')) {
        return buscar.call(net, String(url).replace('https://api.steampowered.com', `${origem}/steam`), opcoes)
      }
      if (String(url).startsWith('https://api.klipy.com/')) {
        return buscar.call(net, String(url).replace('https://api.klipy.com', `${origem}/klipy`), opcoes)
      }
      return String(url).includes('GetGameAchievements')
        ? new Promise((_, rejeitar) =>
            opcoes.signal.addEventListener('abort', () => rejeitar(opcoes.signal.reason))
          )
        : buscar.call(net, url, opcoes)
    }
  }, { origem: new URL(servidor.endereco).origin, imagem: desenharImagem('farol') })
  await mostrarVerificacao(app.context())
  // Quem entra por e-mail escolhe um nome e depois liga a Steam à mesma conta.
  await botao(pagina, 'Entrar com e-mail').waitFor()
  await pagina.waitForTimeout(500)
  await foto('entrar')
  await botao(pagina, 'Entrar com e-mail').click()
  await pagina.getByRole('textbox', { name: 'E-mail' }).fill('ana@exemplo.com')
  // Só dá para pedir o código depois da verificação humana, que vale uma vez.
  const humano = pagina.frameLocator('iframe[title="Verificação humana"]')
  await humano.getByRole('button', { name: 'Sou humano' }).waitFor()
  assert.equal(await botao(pagina, 'Enviar código').isDisabled(), true)
  await foto('verificacao-humana')
  await humano.getByRole('button', { name: 'Sou humano' }).click()
  await botao(pagina, 'Enviar código').click()
  await botao(pagina, 'Trocar o e-mail ou pedir outro código').click()
  await humano.getByRole('button', { name: 'Sou humano' }).waitFor()
  assert.equal(await botao(pagina, 'Enviar código').isDisabled(), true)
  await humano.getByRole('button', { name: 'Sou humano' }).click()
  await botao(pagina, 'Enviar código').click()
  await pagina.getByRole('textbox', { name: 'Código', exact: true }).fill('000000')
  await botao(pagina, 'Continuar').click()
  await pagina.getByText('Código errado ou vencido').waitFor()
  await foto('codigo-email')
  await pagina.getByRole('textbox', { name: 'Código', exact: true }).fill('123456')
  await botao(pagina, 'Continuar').click()
  await pagina.getByLabel('Nome no Kymera').fill('Aninha')
  await botao(pagina, 'Salvar').click()
  await botao(pagina, 'Perfil').click()
  await titulo(pagina, 'Aninha')
  await pagina.getByText('Ligue a Steam em Configurações').waitFor()
  await botao(pagina, 'Configurações').click()
  const logins = pagina.getByRole('list', { name: 'Formas de entrar' })
  assert.equal(await logins.getByRole('button').count(), 0)
  await botao(pagina, 'Ligar Steam').click()
  await logins.getByText('Steam').waitFor()
  await botao(pagina, 'Ligar Epic Games').click()
  await pagina.getByText('Juntar as duas contas?').waitFor()
  await botao(pagina, 'Juntar').click()
  await logins.getByText('Epic Games').waitFor()
  await foto('formas-de-entrar')
  await botao(logins, 'Desligar e-mail').click()
  await botao(pagina, 'Desligar').last().click()
  await logins.getByText('e-mail', { exact: true }).waitFor({ state: 'hidden' })
  await botao(pagina, 'Menu da conta').click()
  await botao(pagina, 'Sair').click()
  await soLogin()

  // Com tudo lento, a pessoa vê o que está carregando, e o nível só aparece quando está certo.
  const soltarJogos = servidor.segurar('/eu/jogos')
  const soltarContagens = servidor.segurar('/eu/conquistas')
  await botao(pagina, 'Entrar com a Steam').click()
  await titulo(pagina, 'Abrindo a sua biblioteca')
  await foto('abrindo')
  soltarJogos()
  await botao(pagina, 'Perfil').click()
  await titulo(pagina, 'Ana')
  await pagina.getByText('Calculando o seu nível').waitFor()
  const carregando = pagina.getByRole('progressbar', { name: 'Contando suas conquistas' })
  await carregando.getByText('0 de 6 jogos').waitFor()
  assert.equal(await pagina.getByText(/^Nível/).count(), 0)
  await pagina.waitForTimeout(900)
  await foto('contando')
  soltarContagens()
  const numeros = pagina.locator('.numeros')
  await numeros.getByText('8 Jogos').waitFor()
  await numeros.getByText('1.245 Conquistas').waitFor()
  await numeros.getByText('1 Platina').waitFor()
  const maisJogados = pagina.getByRole('region', { name: 'Mais jogados' })
  await maisJogados.getByRole('listitem').first().getByText('3 h').waitFor()
  // Quem jogou Dunas hoje foi a outra conta.
  const vistos = await pagina.evaluate(() => window.kymera.listarJogos())
  assert.ok(vistos.every((j) => !j.ultimaVez || j.ultimaVez < '2026-02-02'), 'os jogos da outra conta não podem aparecer')
  // 1.245 conquistas, a platina de um jogo com 1.230 e 7 horas dão 247.850 XP.
  await pagina.getByText('Nível 238', { exact: true }).waitFor()
  const vitrine = pagina.getByRole('region', { name: 'Vitrine de conquistas' })
  await vitrine.getByText('Primeira noite').waitFor()
  await vitrine.locator('img').first().waitFor()
  await pagina.getByRole('progressbar').waitFor({ state: 'hidden' })
  await botao(pagina, 'Kymera Staff').click()
  await pagina.locator('.selo-explicado').getByText('Kymera Staff').waitFor()
  await foto('perfil')
  const abas = pagina.getByRole('navigation', { name: 'Perfil' })
  await botao(abas, 'Conquistas').click()
  await pagina.getByLabel('Ordenar conquistas por').selectOption('novas')
  await pagina.getByText('Primeira noite').waitFor()
  await botao(abas, 'Atividade').click()
  await pagina.getByText('01/02/2026', { exact: true }).waitFor()
  await botao(abas, 'Visão geral').click()
  await botao(pagina, 'Editar perfil').click()
  const editar = pagina.getByRole('dialog')
  await botao(editar, 'Farol').click()
  await editar.getByLabel('Nome', { exact: true }).fill('Ana Luz')
  await editar.getByLabel('Descrição').fill('Coop à noite,\nfarol de dia.')
  await editar.getByLabel('Arquivo da foto').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('nada') })
  await editar.getByText('Não deu para abrir essa imagem.').waitFor()
  await editar.getByLabel('Arquivo da foto').setInputFiles('build/icon.png')
  const recorte = editar.getByLabel('Foto nova')
  const antes = await recorte.evaluate((c) => c.toDataURL())
  await editar.getByLabel('Zoom').fill('2')
  const { x, y } = await recorte.boundingBox()
  await pagina.mouse.move(x + 60, y + 60)
  await pagina.mouse.down()
  await pagina.mouse.move(x + 20, y + 40)
  await pagina.mouse.up()
  assert.notEqual(await recorte.evaluate((c) => c.toDataURL()), antes)
  await foto('editar-perfil')
  await botao(editar, 'Salvar').click()
  await editar.waitFor({ state: 'detached' })
  await pagina.getByRole('heading', { name: 'Ana Luz' }).waitFor()
  await pagina.getByText('farol de dia.').waitFor()
  const { foto: enviada, fundo, ...escritos } = servidor.edicoes.at(-1)
  assert.deepEqual(escritos, { nome: 'Ana Luz', descricao: 'Coop à noite,\nfarol de dia.' })
  assert.match(fundo, /^steam:\d+$/)
  assert.ok(enviada.startsWith('/9j/') && enviada.length < 109_230, 'a foto precisa ser um JPEG de até 80 KB')
  await foto('perfil-editado')
  await botao(pagina, 'Esconder amigos').click()
  await botao(pagina, 'Mostrar amigos').click()
  await maisJogados.getByRole('button', { name: 'Ver todos' }).click()
  await pagina.getByRole('listitem').filter({ hasText: 'Rochedo' }).waitFor()
  await botao(abas, 'Visão geral').click()

  // Amigos: quem está online, um pedido recebido, um enviado e a escolha de ficar invisível.
  const coluna = pagina.getByRole('complementary', { name: 'Amigos' })
  const online = coluna.getByRole('region', { name: 'Online' })
  await online.getByText('Farol').waitFor()
  await botao(online, 'Ouvir no Spotify: Maré alta, de Os Faróis').waitFor()
  await online.getByText('Ausente').waitFor()
  await coluna.getByText('Offline — 1').click()
  await coluna.getByText('Davi').waitFor()
  await foto('amigos')

  // O mini perfil abre com o mouse em cima, junta jogo, música e descrição, e deixa clicar na música.
  const mini = (nome) => pagina.getByRole('group', { name: `Mini perfil de ${nome}` })
  await botao(online, 'Bia Criador de conteúdo verificado').hover()
  await mini('Bia').getByText('Farol').waitFor()
  await mini('Bia').getByText('Chame depois das 21h.').waitFor()
  await foto('mini-perfil-do-amigo')
  await botao(mini('Bia'), 'Ouvir no Spotify: Maré alta, de Os Faróis').hover()
  // Mais do que o quadro espera para fechar.
  await pagina.waitForTimeout(500)
  assert.equal(await mini('Bia').count(), 1, 'o quadro deve ficar aberto com o mouse nele')
  await pagina.mouse.move(640, 790)
  await mini('Bia').waitFor({ state: 'detached' })
  await botao(pagina, 'Perfil').hover()
  await mini('Ana Luz').getByText('farol de dia.').waitFor()
  // O jogo e a música que começam com o quadro aberto aparecem nele. Aqui não há um Spotify.
  const contar = (canal, dados) =>
    app.evaluate(({ BrowserWindow }, [canal, dados]) => BrowserWindow.getAllWindows().forEach((j) => j.webContents.send(canal, dados)), [canal, dados])
  const jogosDeAntes = await pagina.evaluate(() => window.kymera.listarJogos())
  const amigosDeAntes = await pagina.evaluate(() => window.kymera.verAmigos())
  await contar('jogos:mudaram', jogosDeAntes.map((j) => ({ ...j, rodando: j.nome === 'Farol' })))
  await contar('amigos:mudaram', { ...amigosDeAntes, musica: { mostrar: true, tocando: { nome: 'Luz de proa', artista: 'Os Faróis', faixa: null }, escondida: false } })
  await mini('Ana Luz').getByRole('heading', { name: 'Jogando agora' }).waitFor()
  await mini('Ana Luz').getByText('Luz de proa').waitFor()
  await mini('Ana Luz').getByRole('heading', { name: 'Escutando no Spotify' }).waitFor()
  await mini('Ana Luz').getByRole('heading', { name: 'Bio' }).waitFor()
  await foto('mini-perfil-proprio')
  await pagina.keyboard.press('Escape')
  await mini('Ana Luz').waitFor({ state: 'detached' })

  // O perfil com textos compridos, na janela normal e na menor: nada passa da largura nem fica por cima da capa.
  const blocos = pagina.locator('.bloco-do-perfil')
  const tamanho = pagina.viewportSize()
  assert.equal(await blocos.count(), 2)
  await blocos.getByText('Jogando agora').waitFor()
  const curtos = await pagina.evaluate(() =>
    ['.perfil h1', '.perfil .descricao', '.bloco-do-perfil strong', 'button.bloco-do-perfil strong'].map((onde) => {
      const parte = document.querySelector(onde)
      const antes = parte.textContent
      parte.firstChild.data = onde.includes('descricao') ? 'Uma descrição comprida, com tudo. '.repeat(6).slice(0, 190) : 'Umnomesemespaços'.repeat(onde.includes('h1') ? 2 : 6)
      return [onde, antes]
    })
  )
  for (const [nome, medidas] of [['normal', tamanho], ['pequena', { width: 960, height: 600 }]]) {
    await pagina.setViewportSize(medidas)
    await foto(`perfil-comprido-${nome}`)
    const medida = await pagina.evaluate(() => {
      const caixa = (onde) => document.querySelector(onde).getBoundingClientRect()
      const perfil = document.querySelector('.perfil')
      const main = perfil.closest('main')
      return {
        sobra: Math.max(main.scrollWidth - main.clientWidth, perfil.scrollWidth - perfil.clientWidth),
        distancia: caixa('.dados-do-perfil').top - caixa('.capa-do-perfil').bottom,
        foraDoBloco: [...document.querySelectorAll('.bloco-do-perfil')].some((b) => b.scrollWidth > b.clientWidth)
      }
    })
    assert.ok(medida.sobra <= 0 && medida.distancia >= 0 && !medida.foraDoBloco, `${nome}: ${JSON.stringify(medida)}`)
  }
  await pagina.setViewportSize(tamanho)
  await pagina.evaluate((curtos) => curtos.forEach(([onde, antes]) => (document.querySelector(onde).firstChild.data = antes)), curtos)
  // Sem jogo e sem música, os blocos não deixam um buraco.
  await contar('amigos:mudaram', amigosDeAntes)
  await blocos.nth(1).waitFor({ state: 'detached' })
  await foto('perfil-so-com-o-jogo')
  await contar('jogos:mudaram', [])
  await pagina.locator('.blocos-do-perfil').waitFor({ state: 'detached' })
  await foto('perfil-vazio')
  await contar('jogos:mudaram', jogosDeAntes)

  // Conversa: chega uma mensagem nova, a pessoa lê, responde e apaga.
  await pagina.getByRole('button', { name: /Conversas.*1 mensagem nova/ }).waitFor({ timeout: 65_000 })
  await botao(online, 'Bia Criador de conteúdo verificado').click()
  const conversa = pagina.getByRole('region', { name: 'Bia' })
  await conversa.getByTitle('Ver perfil').click()
  const doAmigo = pagina.locator('.do-amigo')
  await doAmigo.getByText('Chame depois das 21h.').waitFor()
  await doAmigo.getByText('Nível 34').waitFor()
  await doAmigo.getByText('1.234').waitFor()
  await doAmigo.getByText('Última volta').waitFor()
  await botao(doAmigo, 'Denunciar').waitFor()
  await botao(doAmigo, 'Bloquear').waitFor()
  const cabe = async () => assert.ok(await doAmigo.evaluate((e) => e.parentElement.scrollWidth <= e.parentElement.clientWidth), 'o perfil do amigo passa da largura')
  await cabe()
  await foto('perfil-do-amigo')
  const tamanhoDaJanela = await pagina.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  await pagina.setViewportSize({ width: 960, height: 600 })
  await cabe()
  await foto('perfil-do-amigo-estreito')
  await pagina.setViewportSize(tamanhoDaJanela)
  await botao(doAmigo, 'Voltar').click()
  // O que o amigo esconde não deixa espaço vazio.
  const { horas: _horas, conquistas: _conquistas, vitrine: _vitrine, ...resto } = servidor.perfis.cheio.resumo
  servidor.perfis.doAmigo = {
    fundo: 'steam:100',
    resumo: { ...resto, nivel: { numero: 34 }, jogados: resto.jogados.map(({ segundos: _, ...j }) => j) }
  }
  await conversa.getByTitle('Ver perfil').click()
  await doAmigo.getByText('Nível 34').waitFor()
  assert.equal(await doAmigo.getByText(/XP|Platina|Vitrine|Horas/).count(), 0)
  await foto('perfil-do-amigo-com-partes-escondidas')
  await pagina.keyboard.press('Escape')
  servidor.perfis.doAmigo = { fundo: null, resumo: {} }
  await conversa.getByTitle('Ver perfil').click()
  await doAmigo.getByText('Bia prefere não mostrar os jogos nem as conquistas.').waitFor()
  await foto('perfil-do-amigo-escondido')
  await botao(doAmigo, 'Conversar').click()
  await doAmigo.waitFor({ state: 'detached' })
  await conversa.getByText('Vi! Valeu cada hora.').waitFor()
  const escrever = conversa.getByRole('textbox', { name: 'Mensagem para Bia' })
  await escrever.fill('Hoje às 21h?')
  await escrever.press('Enter')
  await conversa.getByText('Hoje às 21h?').waitFor()
  await foto('conversa')
  await escrever.fill('falhe')
  await escrever.press('Enter')
  await conversa.getByText('Não deu.').waitFor()
  await botao(conversa, 'Descartar').click()
  await conversa.getByText('Hoje às 21h?').hover()
  await botao(conversa, 'Apagar mensagem').last().click()
  await botao(pagina.getByRole('dialog'), 'Apagar').click()
  await conversa.getByText('Hoje às 21h?').waitFor({ state: 'detached' })
  await pagina.getByRole('button', { name: 'Conversas', exact: true }).waitFor()

  // Imagens escolhidas, coladas e soltas na conversa. A maior ganha uma cópia menor.
  await app.context().route('https://static.klipy.com/**', (rota) =>
    rota.fulfill({ body: desenharGif(rota.request().url()), contentType: 'image/svg+xml' })
  )
  const paraEnviar = conversa.getByRole('list', { name: 'Imagens para enviar' }).getByRole('listitem')
  const seletor = conversa.locator('input[type=file]')
  await seletor.setInputFiles([
    { name: 'praia.png', mimeType: 'image/png', buffer: fazerPng(2600, 1700) },
    { name: 'leia.txt', mimeType: 'text/plain', buffer: Buffer.from('não é imagem') }
  ])
  await pagina.getByText('não conseguiu abrir esse arquivo').waitFor()
  await paraEnviar.first().waitFor()
  await app.evaluate(
    ({ clipboard, ClipboardItem }, png) => clipboard.write([new ClipboardItem({ 'image/png': new Blob([Buffer.from(png, 'base64')], { type: 'image/png' }) })]),
    fazerPng(300, 200, 60).toString('base64')
  )
  await escrever.focus()
  await pagina.keyboard.press('ControlOrMeta+V')
  await paraEnviar.nth(1).waitFor()
  const solto = await pagina.evaluateHandle((gif) => {
    const dados = new DataTransfer()
    dados.items.add(new File([Uint8Array.from(atob(gif), (l) => l.charCodeAt(0))], 'pisca.gif', { type: 'image/gif' }))
    return dados
  }, GIF_PEQUENO.toString('base64'))
  await conversa.locator('.conversa').dispatchEvent('dragover', { dataTransfer: solto })
  await conversa.getByText('Solte para pôr na mensagem').waitFor()
  await foto('soltar-imagem')
  await conversa.locator('.conversa').dispatchEvent('drop', { dataTransfer: solto })
  await paraEnviar.nth(2).waitFor()
  await botao(conversa, 'Tirar a imagem 3').click()
  await escrever.fill('Olha a praia')
  await foto('imagens-para-enviar')
  servidor.anexos.falhar = true
  await escrever.press('Enter')
  await conversa.getByText('Não deu para guardar a imagem agora').waitFor()
  assert.equal(await paraEnviar.count(), 0)
  await botao(conversa, 'Tentar de novo').click()
  await conversa.locator('[data-mensagem]').filter({ hasText: 'Olha a praia' }).locator('.anexos img').nth(1).waitFor()
  const [praia, colada] = servidor.anexos.recebidas.map(({ imagem, previa }) => [Buffer.from(imagem, 'base64'), previa])
  for (const [bytes] of [praia, colada]) assert.equal(bytes.toString('latin1', 8, 12), 'WEBP')
  assert.ok(praia[1], 'a imagem grande deve ter uma cópia menor')
  assert.equal(colada[1], null)
  assert.equal(servidor.anexos.recebidas.length, 2)
  // Uma imagem que se mexe vai como está, e sem texto.
  await seletor.setInputFiles({ name: 'pisca.gif', mimeType: 'image/gif', buffer: GIF_PEQUENO })
  await paraEnviar.first().waitFor()
  await botao(conversa, 'Enviar').click()
  await conversa.locator('[data-mensagem]').getByRole('button', { name: 'Abrir: Imagem de Ana' }).waitFor()
  assert.equal(servidor.anexos.recebidas.at(-1).imagem, GIF_PEQUENO.toString('base64'))
  await pagina.getByRole('navigation', { name: 'Conversas' }).getByText('Você: Imagem').waitFor()
  await conversa.getByRole('button', { name: 'Abrir: Imagem 1 de 2 de Ana' }).click()
  const ampliada = pagina.getByRole('dialog', { name: 'Imagem 1 de 2 de Ana' })
  await ampliada.getByRole('img').waitFor()
  await foto('imagem-ampliada')
  await botao(ampliada, 'Próxima imagem').click()
  await botao(pagina.getByRole('dialog', { name: 'Imagem 2 de 2 de Ana' }), 'Fechar').click()

  // GIFs: a busca, mais uma página ao rolar, e o envio sem mexer no que está escrito.
  await escrever.fill('rascunho')
  await botao(conversa, 'GIFs').click()
  const gifs = conversa.locator('.gifs')
  await botao(gifs, 'do momento 1').waitFor()
  await gifs.getByLabel('Buscar GIF').fill('nada')
  await gifs.getByText('Nenhum GIF com esse nome.').waitFor()
  await gifs.getByLabel('Buscar GIF').fill('gato')
  await gifs.getByLabel('Buscar GIF').press('Enter')
  await botao(gifs, 'gato 24').scrollIntoViewIfNeeded()
  await botao(gifs, 'gato 25').waitFor()
  await botao(gifs, 'gato 1').scrollIntoViewIfNeeded()
  await foto('escolher-gif')
  await botao(gifs, 'gato 2').click()
  await conversa.getByRole('img', { name: 'GIF: gato 2' }).waitFor()
  assert.equal(await escrever.inputValue(), 'rascunho')
  await escrever.fill('')
  await foto('conversa-com-anexos')
  for (const _ of [1, 2, 3]) {
    await conversa.locator('[data-mensagem]').last().hover()
    await botao(conversa, 'Apagar mensagem').last().click()
    const quantas = await conversa.locator('[data-mensagem]').count()
    await botao(pagina.getByRole('dialog'), 'Apagar').click()
    await conversa.locator('[data-mensagem]').nth(quantas - 1).waitFor({ state: 'detached' })
  }

  // Partidas: a Bia chama, a Ana aceita, marca outra e cancela.
  servidor.receber('Bora jogar Maré? Noite na praia: https://kymera.ornsoft.com.br/partida/MARE2345')
  await escrever.fill('Já vejo!')
  await escrever.press('Enter')
  const chamado = conversa.getByRole('article', { name: 'Partida Noite na praia' })
  await chamado.getByText('1/2 jogadores').waitFor()
  await botao(chamado, 'Participar').click()
  await chamado.getByText('2/2 jogadores').waitFor()
  await foto('convite-de-partida')
  await botao(chamado, 'Desistir').click()
  await botao(chamado, 'Participar').waitFor()

  const atalhos = pagina.getByRole('navigation', { name: 'Conversas' })
  await botao(atalhos, 'Jogos em comum').click()
  await botao(pagina, 'Escolher o que compartilhar').click()
  assert.deepEqual(servidor.partilha(), { com: null, jogos: [] }, 'nenhum jogo pode sair antes da escolha')
  const compartilhar = pagina.getByRole('dialog', { name: 'Compartilhar os meus jogos' })
  await compartilhar.getByRole('radio', { name: /^Meus amigos/ }).check()
  await compartilhar.getByLabel('Buscar nos jogos compartilhados').fill('nebl')
  await compartilhar.getByRole('checkbox', { name: 'Neblina' }).uncheck()
  await foto('partilha')
  await botao(compartilhar, 'Salvar').click()
  const comum = pagina.getByRole('region', { name: 'Jogos em comum' })
  await comum.getByLabel('Comparar com mais alguém').selectOption({ label: 'Bia' })
  await comum.getByText('2 de 2 possuem').waitFor()
  await comum.getByLabel('Comparar com mais alguém').selectOption({ label: 'Caio' })
  await comum.getByText('Caio ainda não compartilha os jogos com você').waitFor()
  await botao(comum, 'Criar partida de Maré').waitFor()
  assert.equal(await comum.getByRole('button', { name: /Neblina/ }).count(), 0, 'o jogo oculto não pode aparecer')
  await foto('jogos-em-comum')
  await botao(comum, 'Criar partida').click()
  const criar = pagina.getByRole('dialog', { name: 'Criar partida' })
  assert.equal(await criar.getByLabel('Jogo', { exact: true }).inputValue(), 'Farol')
  await criar.getByLabel('Nome da partida').fill('Vigília do farol')
  await botao(criar, 'Tirar Caio').click()
  await botao(criar, 'Mais uma vaga').click()
  await foto('criar-partida')
  await botao(criar, 'Enviar convite').click()
  const marcada = pagina.getByRole('dialog', { name: 'Partida' })
  await marcada.getByText('1/5 jogadores').waitFor()
  await botao(marcada, 'Fechar').click()
  await botao(atalhos, 'Partidas').click()
  const minhas = pagina.getByRole('region', { name: 'Partidas' })
  await minhas.getByRole('article', { name: 'Partida Noite na praia' }).waitFor()
  await foto('partidas')
  const vigilia = minhas.getByRole('article', { name: 'Partida Vigília do farol' })
  await botao(vigilia, 'Cancelar partida').click()
  await botao(pagina.getByRole('dialog'), 'Cancelar partida').click()
  await vigilia.waitFor({ state: 'detached' })
  await atalhos.getByRole('button', { name: /^Bia/ }).click()
  await conversa.getByText('Essa partida foi cancelada').waitFor()

  // Servidores: a Ana entra em um com convite e lê o canal, depois cria o próprio.
  const lateral = pagina.getByRole('complementary', { name: 'Servidores' })
  await botao(lateral, 'Adicionar servidor').click()
  const adicionar = pagina.getByRole('dialog', { name: 'Adicionar servidor' })
  await adicionar.getByText('Usar convite').click()
  const convite = adicionar.getByLabel('Código ou link do convite')
  await convite.fill('errado')
  await botao(adicionar, 'Entrar').click()
  await adicionar.getByText('Isso não parece um convite do Kymera.').waitFor()
  await convite.fill('XXXX-9999')
  await adicionar.getByText('Esse convite não existe').waitFor()
  await convite.fill('https://kymera.ornsoft.com.br/convite/TAVE2345')
  await adicionar.getByText('Taverna do Farol').waitFor()
  await foto('entrar-em-servidor')
  await botao(adicionar, 'Entrar').click()
  const geral = pagina.getByRole('region', { name: 'geral' })
  await geral.getByText('Vou levar a lanterna.').waitFor()
  assert.equal(await geral.locator('.mensagem strong').count(), 2, 'cada pessoa deve ter o nome uma vez por bloco')
  // Quem é membro não apaga nem fixa as mensagens dos outros.
  assert.equal(await botao(geral, 'Apagar mensagem').count(), 0)
  assert.equal(await botao(geral, 'Fixar mensagem').count(), 0)
  await geral.getByRole('textbox', { name: 'Mensagem em geral' }).fill('Cheguei!')
  await pagina.keyboard.press('Enter')
  await geral.getByText('Cheguei!').waitFor()
  await botao(lateral, 'Taverna do Farol').waitFor()
  // Quem está no servidor, com o papel, a situação e o jogo de cada um.
  const membros = pagina.getByRole('complementary', { name: 'Membros' })
  await membros.getByRole('region', { name: 'Administração' }).getByText('Farol', { exact: true }).waitFor()
  await membros.getByRole('region', { name: 'Moderação' }).getByText('Duda').waitFor()
  await membros.getByText('Offline, 1 pessoa').click()
  await membros.getByText('Davi').waitFor()
  // De quem não é amigo, só o que o servidor já mostrava.
  await membros.getByText('Duda').hover()
  await mini('Duda').getByText('Pedra').waitFor()
  await mini('Duda').getByText('só aparecem para amigos').waitFor()
  await foto('mini-perfil-no-servidor')
  await geral.locator('.mensagem strong').first().hover()
  await mini('Bia').getByText('Maré alta').waitFor()
  await foto('mini-perfil-na-mensagem')
  // Reagir a uma mensagem, tirar a reação e pôr um emoji no texto.
  const lanterna = geral.locator('.mensagem').filter({ hasText: 'Vou levar a lanterna.' })
  await botao(lanterna, '🔥 2').click()
  await botao(lanterna, '🔥 3').click()
  await botao(lanterna, '🔥 2').waitFor()
  await botao(lanterna, 'Adicionar reação').click()
  await pagina.getByLabel('Buscar emoji').fill('palmas')
  await foto('escolher-emoji')
  await botao(lanterna, 'palmas aplauso').click()
  await botao(lanterna, '👏 1').waitFor()
  await foto('servidor')
  // A busca e as fixadas levam à mensagem.
  await botao(geral, 'Buscar mensagens').click()
  const busca = pagina.getByRole('complementary', { name: 'Buscar mensagens' })
  await busca.getByRole('searchbox').fill('LANTERNA')
  await pagina.keyboard.press('Enter')
  await busca.getByRole('listitem').getByRole('button').click()
  await geral.locator('.achada').filter({ hasText: 'lanterna' }).waitFor()
  await foto('buscar-mensagens')
  await botao(geral, 'Mensagens fixadas').click()
  await pagina.getByRole('complementary', { name: 'Mensagens fixadas' }).getByText('Bem-vinda!').waitFor()
  await botao(pagina.getByRole('complementary', { name: 'Mensagens fixadas' }), 'Fechar').click()
  await membros.waitFor()
  await botao(geral, 'Silenciar canal').click()
  const daTaverna = pagina.getByRole('navigation', { name: 'Taverna do Farol' })
  await daTaverna.getByLabel('Silenciado').waitFor()
  // Quem conta que o canal mudou é o Supabase, que não existe aqui.
  const avisarQueMudou = () =>
    app.evaluate(({ BrowserWindow }) => {
      const [janela] = BrowserWindow.getAllWindows()
      for (let canal = 1; canal < 100; canal++) janela.webContents.send('servidores:canal-mudou', canal)
    })
  // A partida marcada no canal vai como mensagem e entra nos eventos do servidor.
  await botao(geral, 'Criar partida').click()
  await criar.getByLabel('Jogo', { exact: true }).fill('Farol')
  await criar.getByLabel('Nome da partida').fill('Farol na Taverna')
  await botao(criar, 'Publicar convite').click()
  await botao(marcada, 'Fechar').click()
  await avisarQueMudou()
  await geral.getByRole('article', { name: 'Partida Farol na Taverna' }).waitFor()
  await foto('partida-no-canal')
  await botao(daTaverna, 'Eventos').click()
  const eventos = pagina.getByRole('region', { name: 'Eventos' })
  await eventos.getByRole('article', { name: 'Partida Farol na Taverna' }).waitFor()
  assert.equal(await eventos.getByRole('article').count(), 1, 'só entram as partidas deste servidor')
  await foto('eventos')
  await botao(daTaverna, 'Jogos em comum').click()
  await comum.getByLabel('Comparar com mais alguém').selectOption({ label: 'Bia' })
  await comum.getByText('2 de 2 possuem').waitFor()
  await daTaverna.getByRole('button', { name: /^geral/ }).click()

  // Denunciar uma mensagem do Caio e, no mesmo passo, bloquear o autor.
  const doCaio = geral.locator('[data-mensagem]').getByText('Vou levar a lanterna.')
  await doCaio.hover()
  await foto('acoes-da-mensagem')
  await botao(geral.locator('[data-mensagem]').filter({ hasText: 'Vou levar a lanterna.' }), 'Denunciar mensagem').click()
  const denunciar = pagina.getByRole('dialog')
  await botao(denunciar, 'Enviar denúncia').click()
  await denunciar.getByText('Escolha o motivo.').waitFor()
  await denunciar.getByLabel('Assédio, ameaça ou perseguição').check()
  await denunciar.getByLabel('Bloquear também Caio').check()
  await foto('denunciar')
  await botao(denunciar, 'Enviar denúncia').click()
  await denunciar.getByText('Você também bloqueou Caio.').waitFor()
  await foto('denuncia-enviada')
  await botao(denunciar, 'Fechar').click()
  assert.deepEqual(servidor.denuncias.map(({ tipo, motivo }) => [tipo, motivo]), [['canal', 'assedio']])
  await geral.getByText('Mensagem de uma pessoa bloqueada.').waitFor()
  await doCaio.waitFor({ state: 'detached' })
  await membros.getByText('Bloqueado por você').waitFor()
  await foto('bloqueado')
  await botao(geral, 'Mostrar').click()
  await doCaio.waitFor()
  await membros.getByText('Caio').hover()
  await botao(membros, 'Opções de Caio').click()
  await botao(membros, 'Desbloquear').click()
  await membros.getByText('Bloqueado por você').waitFor({ state: 'detached' })

  await botao(lateral, 'Adicionar servidor').click()
  await pagina.getByLabel('Nome do servidor').fill('Galera')
  await pagina.getByRole('radio', { name: 'Montanha' }).check()
  await pagina.getByRole('radio', { name: 'Laranja' }).check()
  await foto('criar-servidor')
  await botao(adicionar, 'Criar').click()
  const canais = pagina.getByRole('navigation', { name: 'Galera' })
  await botao(canais, 'Opções de Galera').click()
  await botao(canais, 'Convidar pessoas').click()
  await botao(pagina.getByRole('dialog'), 'Criar convite').click()
  await pagina.getByText('NOVO-2345').waitFor()
  await pagina.getByText('Vence em 24 horas').waitFor()
  await pagina.getByText('Convite criado e link copiado.').waitFor()
  assert.equal(await app.evaluate(({ clipboard }) => clipboard.readText()), 'https://kymera.ornsoft.com.br/convite/NOVO2345')
  await foto('convites')
  await botao(pagina.getByRole('dialog'), 'Fechar').click()

  // Quem é dono convida um amigo com o botão direito, e o convite vai pela conversa.
  // Nos servidores, a coluna dos amigos dá lugar à dos membros.
  assert.equal(await coluna.isVisible(), false)
  await botao(pagina, 'Social').click()
  await botao(online, 'Bia Criador de conteúdo verificado').click({ button: 'right' })
  await foto('botao-direito')
  await botao(coluna, 'Convidar para servidor').click()
  const convidar = pagina.getByRole('dialog', { name: 'Convidar Bia' })
  assert.equal(await convidar.getByRole('radio').count(), 1, 'só aparecem os servidores de que a pessoa é dona')
  await foto('convidar-amigo')
  await botao(convidar, 'Enviar convite').click()
  const cartao = conversa.locator('.cartao-do-convite')
  await cartao.getByText('Galera').waitFor()
  await foto('convite-na-conversa')
  await botao(cartao, 'Abrir servidor').click()

  // O link de convite abre o Kymera já no servidor, e só entra quem confirmar.
  await app.evaluate(({ app }) => app.emit('second-instance', {}, ['kymera', 'kymera://convite/TAVE2345']))
  await adicionar.getByText('Você já está nele').waitFor()
  await botao(adicionar, 'Cancelar').click()
  await botao(canais, 'Opções de Galera').click()
  await botao(canais, 'Criar canal').click()
  await pagina.getByLabel('Nome do canal').fill('mapas')
  await botao(pagina.getByRole('dialog'), 'Criar').click()
  const mapas = pagina.getByRole('region', { name: 'mapas' })
  await botao(mapas, 'Opções de mapas').click()
  await botao(mapas, 'Apagar canal').click()
  await botao(pagina.getByRole('dialog'), 'Apagar').click()
  await pagina.getByRole('region', { name: 'geral' }).waitFor()
  // Quem cuida do servidor fixa mensagens e muda o papel dos membros.
  await geral.getByRole('textbox', { name: 'Mensagem em geral' }).fill('Leiam as regras.')
  await pagina.keyboard.press('Enter')
  await geral.locator('[data-mensagem]').getByText('Leiam as regras.').waitFor()
  await avisarQueMudou()
  await geral.locator('[data-mensagem]').getByText('Leiam as regras.').hover()
  await botao(geral, 'Fixar mensagem').click()
  await geral.getByLabel('Fixada', { exact: true }).waitFor()
  await membros.getByText('Caio').hover()
  await botao(membros, 'Opções de Caio').click()
  await botao(membros, 'Tornar moderador').click()
  await membros.getByRole('region', { name: 'Moderação' }).getByText('Caio').waitFor()
  await foto('pessoas-do-servidor')
  await botao(canais, 'Opções de Galera').click()
  await botao(canais, 'Apagar servidor').click()
  await botao(pagina.getByRole('dialog'), 'Apagar').click()
  await pagina.getByText('Escolha um servidor').waitFor()
  await botao(pagina, 'Avisos').click()
  await pagina.getByRole('button', { name: 'Pedido de amizade Eva' }).click()
  await botao(pagina.locator('main:not([hidden])'), 'Aceitar Eva').click()
  await online.getByText('Eva').waitFor()
  await botao(coluna, 'Adicionar amigo').click()
  const dialogo = pagina.getByRole('dialog')
  await dialogo.getByText('ABCD-2345').waitFor()
  await dialogo.getByLabel('Código do seu amigo').fill('errado')
  await botao(dialogo, 'Enviar pedido').click()
  await dialogo.getByText('Ninguém tem esse código').waitFor()
  await foto('adicionar-amigo')
  await botao(dialogo, 'Copiar').click()
  await dialogo.getByText('Código copiado').waitFor()
  assert.equal(await app.evaluate(({ clipboard }) => clipboard.readText()), 'ABCD2345')
  await botao(dialogo, 'Trocar código').click()
  await dialogo.getByText('EFGH-2345').waitFor()
  await dialogo.getByLabel('Código do seu amigo').fill('wxyz-6789')
  await botao(dialogo, 'Enviar pedido').click()
  await botao(coluna, 'Cancelar pedido para Fabi').click()
  await coluna.getByText('Fabi').waitFor({ state: 'hidden' })
  // Um pedido de amizade novo toca e mostra um aviso do sistema, que abre os amigos.
  await app.evaluate(({ Notification }) => {
    globalThis.avisosDoSistema = []
    // O Linux dos testes não tem quem mostre avisos.
    Notification.isSupported = () => true
    Notification.prototype.show = function () {
      globalThis.avisosDoSistema.push(this)
    }
  })
  await pagina.evaluate(() => {
    const tocar = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      window.tocou = this.src
      return tocar.call(this)
    }
  })
  servidor.pedirAmizade('Gil')
  await botao(pagina, 'Biblioteca').click()
  await botao(coluna, 'Opções de Bia').click()
  await botao(coluna, 'Desfazer amizade').click()
  await botao(dialogo, 'Desfazer').click()
  await coluna.getByText('Bia', { exact: true }).waitFor({ state: 'hidden' })
  await pagina.waitForFunction(() => /chat/.test(window.tocou ?? ''))
  assert.deepEqual(
    await app.evaluate(() => globalThis.avisosDoSistema.map(({ title, body, silent }) => ({ title, body, silent }))),
    [{ title: 'Pedido de amizade', body: 'Gil quer ser seu amigo', silent: true }]
  )
  await app.evaluate(() => void globalThis.avisosDoSistema[0].emit('click'))
  await botao(pagina.locator('main:not([hidden])'), 'Aceitar Gil').waitFor()
  await botao(pagina, 'Menu da conta').click()
  await foto('modos')
  await botao(pagina, 'Ficar invisível').click()
  await esperarPresenca({ estado: 'invisivel', jogo: null })
  await botao(pagina, 'Menu da conta').click()
  await botao(pagina, 'Aparecer online').click()
  await esperarPresenca({ estado: 'online', jogo: null }, { estado: 'ausente', jogo: null })

  // A música só é lida e contada aos amigos com a opção ligada. Aqui não há um Spotify aberto.
  const caixaDaMusica = (checked) =>
    pagina.getByRole('switch', { name: /^Mostrar a música que estou ouvindo/, checked })
  await botao(pagina, 'Configurações').click()
  await titulo(pagina, 'Conta')
  // A busca acha a categoria pelo que há dentro dela, sem os acentos.
  const categorias = pagina.getByRole('navigation', { name: 'Categorias das configurações' })
  await categorias.getByRole('searchbox').fill('camera')
  await botao(categorias, 'Conta').waitFor({ state: 'detached' })
  await botao(categorias, 'Sons do Kymera').click()
  await titulo(pagina, 'Voz e vídeo')
  await foto('configuracoes-busca')
  await categorias.getByRole('searchbox').fill('')
  await botao(categorias, 'Dados e privacidade').click()
  // Cada parte do perfil pode ser escondida dos amigos.
  const chaveDasHoras = (checked) => pagina.getByRole('switch', { name: /^Horas jogadas/, checked, disabled: false })
  await chaveDasHoras(true).click()
  await chaveDasHoras(false).waitFor()
  assert.deepEqual(servidor.perfis('GET', '/resumo').escondidas, ['horas'])
  await foto('configuracoes-privacidade')
  // O resumo que os amigos veem já foi para o servidor, com os números da própria pessoa.
  const { resumo, celular } = servidor.perfis.enviados.at(-1)
  assert.equal(celular, false)
  assert.ok(resumo.jogos > 0 && resumo.jogados.length > 0 && resumo.nivel.numero > 0)
  assert.ok(resumo.vitrine.some((c) => c.icone === '100/icone.jpg'), 'o ícone vai sem o endereço')
  await botao(categorias, 'Atividade').click()
  // A caixa só muda depois que o processo principal guarda a escolha.
  await caixaDaMusica(false).click()
  await caixaDaMusica(true).waitFor()
  await esperarPresenca({ estado: 'online', jogo: null, musica: null }, { estado: 'ausente', jogo: null, musica: null })
  await caixaDaMusica(true).scrollIntoViewIfNeeded()
  await foto('configuracoes-spotify')
  await caixaDaMusica(true).click()
  await caixaDaMusica(false).waitFor()
  await botao(pagina, 'Perfil').click()
  await botao(abas, 'Visão geral').click()

  // Administração: dar uma assinatura, reativar uma conta e cuidar de um servidor.
  await botao(pagina, 'Menu da conta').click()
  await botao(pagina, 'Administração').click()
  await titulo(pagina, 'Administração')
  const pessoasDoKymera = pagina.getByRole('list', { name: 'Pessoas' })
  await botao(pessoasDoKymera, 'Opções de Ana').click()
  assert.equal(await botao(pessoasDoKymera, 'Apagar conta').count(), 0, 'ninguém suspende nem apaga a própria conta por aqui')
  await botao(pessoasDoKymera, 'Dar selo').click()
  await dialogo.getByLabel(/^Kymera Staff/).check()
  await botao(dialogo, 'Salvar').click()
  await pessoasDoKymera.getByRole('img', { name: 'Kymera Staff' }).waitFor()
  // O Caio mudou de nome depois de receber o selo, e a administração confirma o nome novo.
  await pagina.getByLabel('Só com selo de verificação').check()
  await pessoasDoKymera.getByText('Bia', { exact: true }).waitFor({ state: 'detached' })
  await pessoasDoKymera.getByText(/parado, porque o nome confirmado era “Caio Joga”/).waitFor()
  await foto('selo-parado')
  await pessoasDoKymera.getByRole('button', { name: /^Opções de Caio/ }).click()
  await botao(pessoasDoKymera, 'Mudar selo').click()
  await foto('dar-selo')
  await botao(dialogo, 'Salvar').click()
  await pessoasDoKymera.getByRole('img', { name: 'Criador de conteúdo verificado' }).waitFor()
  await pagina.getByLabel('Só com selo de verificação').uncheck()
  await botao(pessoasDoKymera, 'Opções de Bia').click()
  await foto('administracao')
  await botao(pessoasDoKymera, 'Dar assinatura').click()
  await dialogo.getByLabel('Plano').selectOption('pro')
  await dialogo.getByLabel('Vale por').selectOption('0')
  await foto('dar-assinatura')
  await botao(dialogo, 'Salvar').click()
  await pessoasDoKymera.getByText('Kymera Pro', { exact: true }).waitFor()
  await pagina.getByLabel('Procurar pessoa').fill('caio')
  await pessoasDoKymera.getByText('Bia', { exact: true }).waitFor({ state: 'detached' })
  await pessoasDoKymera.getByRole('button', { name: /^Opções de Caio/ }).click()
  await botao(pessoasDoKymera, 'Reativar conta').click()
  await botao(dialogo, 'Reativar').click()
  await pessoasDoKymera.getByText('Suspensa').waitFor({ state: 'detached' })
  // Banir por um crime exige o laudo. Sem ele, a conta fica suspensa por um tempo.
  await pagina.locator('.partes').getByText('Denúncias').click()
  const recebidas = pagina.getByRole('list', { name: 'Denúncias' })
  await botao(recebidas, 'Analisar a denúncia sobre Caio').nth(1).waitFor()
  await foto('administracao-denuncias')
  await botao(recebidas, 'Analisar a denúncia sobre Caio').first().click()
  await botao(dialogo, 'Mostrar 1 imagem').click()
  await dialogo.getByAltText('Imagem denunciada').waitFor()
  await dialogo.getByText('Remover o conteúdo').click()
  await dialogo.getByLabel('Motivo da decisão').fill('Mensagem agressiva.')
  await foto('analisar-denuncia')
  await botao(dialogo, 'Decidir').click()
  await botao(recebidas, 'Analisar a denúncia sobre Caio').nth(1).waitFor({ state: 'detached' })
  await botao(recebidas, 'Analisar a denúncia sobre Caio').click()
  await dialogo.getByText('Remover e banir a conta').click()
  await dialogo.getByLabel('Motivo da decisão').fill('Venda de contas.')
  await botao(dialogo, 'Decidir').click()
  await dialogo.getByText(/^Diga qual é o laudo/).waitFor()
  await dialogo.getByLabel('Laudo da investigação').scrollIntoViewIfNeeded()
  await foto('banir-com-laudo')
  await dialogo.getByText('Remover e suspender a conta').click()
  await botao(dialogo, 'Decidir').click()
  await pagina.getByText('Nenhuma denúncia para analisar.').waitFor()
  await pagina.getByLabel('Já decididas').check()
  await recebidas.getByText(/Suspensão de 7 dias/).waitFor()
  // Trocar de parte também limpa a busca.
  await pagina.locator('.partes').getByText('Servidores').click()
  const todosOsServidores = pagina.getByRole('list', { name: 'Servidores' })
  await botao(todosOsServidores, 'Opções de Taverna do Farol').click()
  await foto('administracao-servidores')
  await botao(todosOsServidores, 'Dar selo').click()
  await dialogo.getByLabel(/^Servidor oficial/).check()
  await foto('selo-de-servidor')
  await botao(dialogo, 'Salvar').click()
  await todosOsServidores.getByRole('img', { name: 'Servidor oficial' }).waitFor()
  await botao(todosOsServidores, 'Opções de Taverna do Farol').click()
  await botao(todosOsServidores, 'Trocar o dono').click()
  await dialogo.getByText('Caio').click()
  await botao(dialogo, 'Trocar o dono').click()
  await todosOsServidores.getByText('Dono: Caio').waitFor()
  await botao(todosOsServidores, 'Opções de Taverna do Farol').click()
  await botao(todosOsServidores, 'Apagar servidor').click()
  // Sem o nome escrito, o botão não funciona.
  assert.equal(await botao(dialogo, 'Apagar').isDisabled(), true)
  await dialogo.getByLabel(/^Para confirmar/).fill('Taverna do Farol')
  await botao(dialogo, 'Apagar').click()
  await pagina.getByText('Nada encontrado.').waitFor()
  await botao(pagina, 'Perfil').click()
  await titulo(pagina, 'Ana')

  // Cada conquista de um jogo, com as secretas escondidas.
  await maisJogados.getByRole('button', { name: 'Ver Farol' }).click()
  await titulo(pagina, 'Farol')
  const partes = pagina.getByRole('navigation', { name: 'Partes da página' })
  await usarPaginaDoJogo()
  await botao(partes, 'Conquistas').click()
  const itens = pagina.locator('.conquistas li')
  await itens.first().waitFor()
  const textos = await itens.allInnerTexts()
  assert.deepEqual(
    textos.map((t) => t.split('\n')[0]),
    ['Primeira noite', 'Luz acesa', 'Conquista secreta']
  )
  assert.match(textos[0], /Feita em 01\/02\/2026/)
  await foto('conquistas')
  await botao(pagina, 'Voltar').click()
  await titulo(pagina, 'Ana')
  // O foco volta para o cartão de onde a pessoa saiu.
  assert.equal(await pagina.evaluate(() => document.activeElement?.ariaLabel), 'Ver Farol')
  await botao(pagina, 'Biblioteca').click()
  await foto('conta')
  // A busca também acha jogos da loja, que abrem a mesma página.
  await pagina.getByLabel('Buscar jogos').fill('farol')
  await botao(pagina, 'Ver Farol do Norte').waitFor()
  await foto('busca-na-loja')
  await botao(pagina, 'Ver Farol do Norte').click()
  await titulo(pagina, 'Farol do Norte')
  await botao(pagina, 'Ver na Steam').click()
  await pagina.getByText('GG.deals', { exact: true }).first().waitFor()
  await foto('jogo-de-fora')
  await pagina.keyboard.press('Escape')
  await pagina.getByLabel('Buscar jogos').fill('')
  await botao(pagina, 'Instalar Maré').click()
  await pagina.waitForTimeout(200)
  assert.equal(await app.evaluate(() => globalThis.enderecoAberto), 'steam://install/600')
  await pagina.getByRole('button', { name: /^Instalados/ }).click()
  await pagina.getByRole('heading', { name: 'Maré' }).waitFor({ state: 'hidden' })

  // RetroAchievements: a pessoa liga a conta, e o Kymera acha o emulador aberto fora dele.
  await botao(pagina, 'Conquistas').click()
  await botao(pagina, 'Ligar conta').waitFor()
  await foto('retro-desligado')
  const contadas = async () =>
    Number((await pagina.locator('header.cabecalho').getByText(/ conquistas?$/).innerText()).replace(/\D/g, ''))
  const semRetro = await contadas()
  await botao(pagina, 'Ligar conta').click()
  await dialogo.getByLabel('Seu nome no RetroAchievements').fill('ana')
  await dialogo.getByLabel('Web API Key').fill('errada')
  await botao(dialogo, 'Ligar').click()
  await dialogo.getByText('não aceitou a chave').waitFor()
  await dialogo.getByLabel('Web API Key').fill(CHAVE)
  await foto('retro-ligar')
  await botao(dialogo, 'Ligar').click()
  await pagina.getByText('1.245 pontos no hardcore').waitFor()
  assert.deepEqual(servidor.retro, { usuario: '00ANA', chave: CHAVE })
  await pagina.getByRole('button', { name: /^Sonic the Hedgehog/ }).click()
  await dialogo.getByText('Isso foi fácil').waitFor()
  await foto('retro-jogo')
  await botao(dialogo, 'Fechar').click()
  await dialogo.waitFor({ state: 'detached' })
  // As dos seis jogos do site entram no total, no perfil e no nível, mesmo sem eles na biblioteca.
  const comRetro = await contadas()
  assert.equal(comRetro, semRetro + 2 + 19 + 18 + 17 + 16 + 15)
  await botao(pagina, 'Perfil').click()
  await pagina.locator('.numeros').getByText(`${comRetro.toLocaleString('pt-BR')} Conquistas`).waitFor()
  await foto('retro-no-perfil')
  await botao(pagina.getByRole('navigation', { name: 'Perfil' }), 'Atividade').click()
  await pagina.locator('.atividade').getByText('Sonic the Hedgehog').first().waitFor()
  await foto('retro-na-atividade')
  await botao(pagina.getByRole('navigation', { name: 'Perfil' }), 'Conquistas').click()
  await pagina.getByRole('button', { name: /^Isso foi fácil/ }).click()
  await dialogo.getByRole('heading', { name: 'Sonic the Hedgehog' }).waitFor()
  await botao(dialogo, 'Fechar').click()
  await dialogo.waitFor({ state: 'detached' })
  await botao(pagina.getByRole('navigation', { name: 'Perfil' }), 'Visão geral').click()
  await botao(pagina.getByRole('navigation', { name: 'Principal' }), 'Conquistas').click()
  if (!windows) {
    retro.jogandoEm = new Date()
    const emulador = spawn('bash', ['-c', 'exec -a retroarch sleep 60'])
    await pagina.getByText('Jogando Sonic the Hedgehog (Mega Drive) no RetroArch').waitFor({ timeout: 30_000 })
    await foto('retro')
    await esperarPresenca({ estado: 'online', jogo: { nome: 'Sonic the Hedgehog', appId: null } })
    emulador.kill()
    await pagina.getByText('no RetroArch').waitFor({ state: 'detached', timeout: 30_000 })
  }
  // A ROM da biblioteca mostra as conquistas do jogo com o mesmo nome.
  await botao(pagina, 'Biblioteca').click()
  const sonic = join(pasta, 'Sonic_the_Hedgehog_(USA).md')
  writeFileSync(sonic, 'x')
  await adicionarPor(pagina, 'Jogo do PC')
  await botao(pagina, 'Abrir com outro programa').click()
  await escolher(sonic)
  await botao(pagina, 'Escolher: Arquivo').click()
  await escolher(emulador)
  await botao(pagina, 'Escolher outro').click()
  await pagina.getByRole('option', { name: 'emulador' }).waitFor({ state: 'attached' })
  await botao(pagina, 'Adicionar').click()
  await abrirPagina(pagina, 'Sonic the Hedgehog (USA)')
  await botao(partes, 'Conquistas').click()
  await pagina.getByText('Isso foi fácil').waitFor()
  await foto('retro-na-biblioteca')
  await botao(pagina, 'Remover Sonic the Hedgehog (USA)').click()
  await botao(pagina, 'Remover').click()
  await titulo(pagina, 'Minha biblioteca')

  // Saves: a pessoa liga o Drive, guarda, e depois recebe o save de outro computador antes de jogar.
  const pastaDoSave = join(pasta, 'saves do farol')
  const save = join(pastaDoSave, 'um.sav')
  mkdirSync(pastaDoSave)
  writeFileSync(save, 'primeira noite')
  await app.evaluate(({ dialog }, caminho) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [caminho] })
  }, pastaDoSave)
  await botao(pagina, 'Saves').click()
  await foto('saves-desligado')
  await botao(pagina, 'Ligar o Google Drive').click()
  await titulo(pagina, 'Saves')
  await pagina.getByText('Google Drive de ana@exemplo.com').waitFor()
  await pagina.getByText('2 jogos sem save encontrado').click()
  await botao(pagina, 'Escolher pasta de Farol').click()
  const daqui = pagina.getByRole('region', { name: 'Neste computador' })
  await daqui.getByText('Ainda sem cópia na nuvem').waitFor()
  await botao(daqui, 'Guardar Farol').click()
  await daqui.getByText(/^Guardado hoje/).waitFor()
  writeFileSync(save, 'segunda noite')
  await botao(pagina, 'Atualizar').click()
  await botao(pagina, 'Guardar 1 save').click()
  await daqui.getByText(/^Guardado hoje/).waitFor()
  await botao(pagina, 'Histórico de Farol').click()
  await foto('saves')
  assert.equal(drive.copias().length, 2)

  drive.repetirEm('Notebook', drive.copias()[0])
  await botao(pagina, 'Atualizar').click()
  await pagina.getByText('Há um save de Notebook').waitFor()
  await foto('saves-novo')
  await botao(pagina, 'Biblioteca').click()
  await botao(pagina, 'Jogar Farol').click()
  await pagina.getByRole('radio', { name: 'Notebook' }).waitFor()
  await foto('saves-escolher')
  await botao(pagina, 'Usar e jogar').click()
  await pagina.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal(readFileSync(save, 'utf8'), 'primeira noite')
  assert.equal(await app.evaluate(() => globalThis.enderecoAberto), 'steam://rungameid/100')
  await pagina.getByRole('button', { name: 'Saves', exact: true }).click()
  await botao(pagina, 'Histórico de Farol').click()
  await pagina.getByRole('button', { name: /^Apagar a cópia/ }).last().click()
  await botao(pagina.getByRole('dialog'), 'Apagar').click()
  await pagina.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal(drive.copias().length, 2)

  // Um jogo adicionado à mão grava em duas pastas, e a pessoa diz qual delas é a do save.
  if (!windows) {
    const pastaDaIlha = join(pasta, 'Ilha de Prata')
    mkdirSync(pastaDaIlha)
    const ilha = join(pastaDaIlha, 'ilha.sh')
    writeFileSync(ilha, '#!/bin/sh\ncd "$(dirname "$0")"\nmkdir -p saves savegames\necho 1 > saves/um.dat\necho 2 > savegames/dois.dat\nsleep 2\n')
    chmodSync(ilha, 0o755)
    await botao(pagina, 'Biblioteca').click()
    await escolher(ilha)
    await adicionarPor(pagina, 'Jogo do PC')
    await botao(pagina, 'Escolher arquivo').click()
    await pagina.getByRole('textbox', { name: 'Nome' }).fill('Ilha de Prata')
    await botao(pagina, 'Adicionar').click()
    await botao(pagina, 'Jogar Ilha de Prata').click()
    await pagina.getByRole('button', { name: 'Saves', exact: true }).click()
    const falta = pagina.getByRole('region', { name: 'Diga onde o save fica' })
    await falta.getByText('Qual é a do save?').waitFor({ timeout: 30_000 })
    await foto('saves-duvida')
    await botao(falta, `Usar ${join(pastaDaIlha, 'saves')}`).click()
    await falta.waitFor({ state: 'hidden' })
    await daqui.getByRole('heading', { name: 'Ilha de Prata' }).waitFor()
    for (let i = 0; i < 50 && drive.copias().length < 3; i++) await new Promise((pronto) => setTimeout(pronto, 100))
    assert.equal(drive.copias().length, 3)
  }

  // Fechar a janela avisa os amigos antes de o aplicativo terminar.
  const terminou = app.waitForEvent('close')
  await pagina.close({ runBeforeUnload: false })
  await terminou
  await esperarPresenca({ estado: 'invisivel', jogo: null, saindo: true })

  // A conta continua depois de fechar, mesmo com o servidor fora do ar.
  servidor.fechar()
  ;({ app, pagina } = await abrir())
  await botao(pagina, 'Perfil').click()
  await titulo(pagina, 'Ana')
  await botao(pagina, 'Menu da conta').click()
  await botao(pagina, 'Sair').click()
  await botao(pagina, 'Entrar com a Steam').waitFor()
  await soLogin()

  // Quem usou o aplicativo com um nome antigo continua com a biblioteca. Só o Linux deixa trocar a pasta padrão.
  if (!windows) {
    args.shift()
    env.KYMERA_SERVIDOR = ''
    for (const nome of ['Chimera', 'Kimera']) {
      await app.close()
      env.XDG_CONFIG_HOME = join(pasta, `config-${nome}`)
      const antiga = join(env.XDG_CONFIG_HOME, nome)
      mkdirSync(antiga, { recursive: true })
      copyFileSync(join(pasta, 'dados/biblioteca-conta-email.json'), join(antiga, 'biblioteca.json'))
      ;({ app, pagina } = await abrir())
      await titulo(pagina, 'Dunas "II"')
    }
  }

  // Epic, GOG e Battle.net, em uma biblioteca nova.
  await app.close()
  const battlenet = criarBattleNet(pasta)
  const epic = criarEpic(pasta)
  args.unshift(`--user-data-dir=${join(pasta, 'dados-lojas')}`)
  Object.assign(env, {
    KYMERA_PASTA_STEAM: join(pasta, 'sem-steam'),
    KYMERA_PASTA_EPIC: epic.manifestos,
    KYMERA_REGISTRO_GOG: criarGog(pasta, windows ? process.execPath : undefined),
    KYMERA_REGISTRO_BATTLENET: battlenet.registro,
    KYMERA_SERVIDOR: ''
  })
  ;({ app, pagina } = await abrir())
  await botao(pagina, 'Biblioteca').click()
  await adicionarPor(pagina, 'Importar de outro launcher')
  await botao(pagina, 'Concluir').click()
  await pagina.getByText('5 jogos', { exact: true }).waitFor()
  await foto('lojas')

  // Aberto pelo Battle.net, sem passar pelo Kymera.
  const cod = join(battlenet.jogo, 'cod.exe')
  copyFileSync(process.execPath, cod)
  const porFora = spawn(cod, ['-e', 'setTimeout(() => {}, 120000)'], { stdio: 'ignore' })
  await botao(pagina, 'Call of Duty está aberto').waitFor({ timeout: 30_000 })
  await foto('battlenet-aberto')
  porFora.kill()
  await botao(pagina, 'Jogar Call of Duty').waitFor({ timeout: 40_000 })

  const vale = pagina.getByRole('listitem').filter({ hasText: 'Vale É "II"' })
  await botao(pagina, 'Jogar Vale É "II"').click()
  if (!windows) await botao(pagina, 'Vale É "II" está aberto').waitFor()
  await vale.getByText('Jogado hoje').waitFor()
  await botao(pagina, 'Jogar Vale É "II"').waitFor({ timeout: windows ? 40_000 : undefined })

  // No lugar da Epic, abre um programa que fica na pasta do jogo por 30 segundos.
  const aurora = join(epic.jogo, 'Aurora.exe')
  if (windows) copyFileSync(process.execPath, aurora)
  await app.evaluate(({ shell }, programa) => {
    shell.openExternal = async (endereco) => {
      globalThis.enderecoAberto = endereco
      if (!programa) return
      const { spawn } = process.getBuiltinModule('node:child_process')
      spawn(programa, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: 'ignore' })
    }
  }, windows ? aurora : null)
  await botao(pagina, 'Jogar Aurora Ação').click()
  await pagina.getByRole('listitem').filter({ hasText: 'Aurora' }).getByText('Jogado hoje').waitFor()
  assert.equal(
    await app.evaluate(() => globalThis.enderecoAberto),
    'com.epicgames.launcher://apps/espaco%3Aitem%3AAurora?action=launch&silent=true'
  )
  if (windows) {
    await botao(pagina, 'Aurora Ação está aberto').waitFor({ timeout: 30_000 })
    await foto('epic-aberta')
    await botao(pagina, 'Jogar Aurora Ação').waitFor({ timeout: 60_000 })
    const [jogado] = await pagina.evaluate(async () =>
      (await window.kymera.listarJogos()).filter((j) => j.origem === 'epic')
    )
    assert.ok(jogado.segundosJogados >= 10 && jogado.segundosJogados <= 45, `${jogado.segundosJogados} s`)
  }

  await abrirPagina(pagina, 'Antigo')
  await botao(pagina, 'Ocultar Antigo').click()
  await foto('ocultar-gog')
  await botao(pagina, 'Ocultar').click()
  await pagina.getByText('4 jogos').waitFor()
  // No Windows, a pasta de dados ainda é a do começo do teste.
  const guardada = join(await app.evaluate(({ app }) => app.getPath('userData')), 'biblioteca.json')
  await app.close()
  // As horas de antes das conquistas do Kymera também valem.
  const comHoras = JSON.parse(readFileSync(guardada, 'utf8'))
  const doVale = Object.entries(comHoras.lojas.uso).find(([id]) => id.startsWith('gog:'))[1]
  doVale.segundosJogados = 11.5 * 3600
  writeFileSync(guardada, JSON.stringify(comHoras))
  ;({ app, pagina } = await abrir())
  await botao(pagina, 'Biblioteca').click()
  await pagina.getByText('4 jogos').waitFor()
  await foto('lojas-com-conquistas')
  await abrirPagina(pagina, 'Vale É "II"')
  await botao(pagina.getByRole('navigation', { name: 'Partes da página' }), 'Conquistas').click()
  await pagina.getByText('Estas conquistas são do Kymera').waitFor()
  const doKymera = pagina.locator('.conquistas li')
  assert.equal(await doKymera.count(), 10)
  assert.equal(await doKymera.filter({ hasText: 'Feita' }).count(), 3)
  await doKymera.filter({ hasText: 'Dedicação' }).getByText('Faltam 14 h').waitFor()
  await foto('conquistas-do-kymera')
  await pagina.keyboard.press('Escape')
  await botao(pagina, 'Conquistas').click()
  await pagina.getByText('Já é de casa').waitFor()
  await foto('colecao-do-kymera')

  assert.deepEqual(erros, [])
  console.log('Aplicativo abriu, e a biblioteca funciona do começo ao fim.')
} finally {
  await app.close()
  servidor.fechar()
  drive.fechar()
  siteDoRetro.close()
  rmSync(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
