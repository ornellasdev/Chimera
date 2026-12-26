import { copyFileSync, chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

function escrever(arquivo, conteudo, codificacao = 'utf8') {
  mkdirSync(dirname(arquivo), { recursive: true })
  writeFileSync(arquivo, conteudo, codificacao)
}

/** Cria em `pasta` os manifestos que a Epic deixa no computador. */
export function criarEpic(pasta) {
  const manifestos = join(pasta, 'Epic')
  const jogo = join(pasta, 'Jogos da Epic', 'Aurora')
  mkdirSync(jogo, { recursive: true })
  const base = {
    bIsIncompleteInstall: false,
    AppCategories: ['public', 'games', 'applications'],
    CatalogNamespace: 'espaco',
    CatalogItemId: 'item',
    InstallLocation: jogo
  }
  const itens = {
    aurora: { AppName: 'Aurora', DisplayName: 'Aurora Ação™' },
    repetido: { AppName: 'Aurora', DisplayName: 'Aurora Ação™' },
    extra: { AppName: 'AuroraExtra', DisplayName: 'Extra', AppCategories: ['public', 'addons'] },
    metade: { AppName: 'Metade', DisplayName: 'Metade', bIsIncompleteInstall: true },
    apagado: { AppName: 'Apagado', DisplayName: 'Apagado', InstallLocation: join(pasta, 'nada') },
    motor: { AppName: 'UE_5.6', DisplayName: 'Unreal Engine', AppCategories: ['public', 'engines'] }
  }
  for (const [nome, item] of Object.entries(itens)) {
    escrever(join(manifestos, `${nome}.item`), JSON.stringify({ ...base, ...item }))
  }
  escrever(join(manifestos, 'cortado.item'), '{"AppName":')
  return { manifestos, jogo }
}

const INICIO_DO_REGISTRO = '\ufeffWindows Registry Editor Version 5.00\r\n\r\n'
const chaveDoRegistro = (nome, valores) =>
  `[HKEY_LOCAL_MACHINE\\SOFTWARE\\WOW6432Node\\${nome}]\r\n` +
  Object.entries(valores)
    .map(([n, v]) => `"${n}"="${v.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"\r\n`)
    .join('') +
  '\r\n'

/** Cria em `pasta` os jogos do Battle.net e a cópia da lista de programas do Windows. */
export function criarBattleNet(pasta) {
  const jogos = join(pasta, 'Jogos do Battle.net')
  const jogo = join(jogos, 'Call of Duty')
  const programa = join(jogos, 'Battle.net', 'Battle.net.exe')
  escrever(programa, '')
  mkdirSync(jogo, { recursive: true })
  mkdirSync(join(jogos, 'Novo'), { recursive: true })
  const chave = (nome, uid, instalado) =>
    chaveDoRegistro(`Microsoft\\Windows\\CurrentVersion\\Uninstall\\${nome}`, {
      DisplayName: nome,
      InstallLocation: instalado,
      UninstallString: uid
        ? `"C:\\ProgramData\\Battle.net\\Agent\\Blizzard Uninstaller.exe" --lang=ptBR --uid=${uid} --displayname="${nome}"`
        : '"C:\\Outro\\unins000.exe"'
    })
  const registro = join(pasta, 'programas.reg')
  escrever(
    registro,
    INICIO_DO_REGISTRO +
      chave('Battle.net', 'battle.net', dirname(programa)) +
      chave('Call of Duty', 'auks', jogo) +
      chave('Jogo Novo', 'novo_beta', join(jogos, 'Novo')) +
      chave('Apagado', 'zeus', join(jogos, 'nada')) +
      chave('Outro Programa', null, jogo),
    'utf16le'
  )
  return { registro, jogo, programa }
}

/** Cria em `pasta` os jogos da GOG e a cópia do registro do Windows. `executavel` é copiado para o jogo. */
export function criarGog(pasta, executavel) {
  const jogos = join(pasta, 'Jogos da GOG')
  const vale = join(jogos, 'Vale É')
  const programa = join(vale, 'bin', 'vale.sh')
  escrever(programa, '#!/bin/sh\nsleep 3\n')
  if (executavel) copyFileSync(executavel, programa)
  chmodSync(programa, 0o755)
  escrever(
    join(vale, 'goggame-111.info'),
    JSON.stringify({
      gameId: '111',
      playTasks: [
        { isPrimary: false, type: 'FileTask', path: 'config.exe' },
        { isPrimary: true, type: 'FileTask', path: 'bin\\vale.sh', workingDir: 'bin', arguments: '-conf "a b"' }
      ]
    })
  )
  const antigo = join(jogos, 'Antigo')
  escrever(join(antigo, 'antigo.exe'), '')

  const registro = join(pasta, 'gog.reg')
  const chave = (id, valores) => chaveDoRegistro(`GOG.com\\Games\\${id}`, valores)
  escrever(
    registro,
    INICIO_DO_REGISTRO +
      chaveDoRegistro('GOG.com\\Games', {}) +
      chave('111', { gameName: 'Vale É "II"', path: vale, dependsOn: '' }) +
      chave('112', { gameName: 'Trilha do Vale', path: vale, dependsOn: '111' }) +
      chave('222', { gameName: 'Antigo', path: antigo, exe: join(antigo, 'antigo.exe') }) +
      chave('333', { gameName: 'Apagado', path: join(jogos, 'nada') }) +
      chave('444', { gameName: 'Sem Programa', path: antigo }),
    'utf16le'
  )
  return registro
}
