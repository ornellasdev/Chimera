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

  const chave = (id, valores) =>
    `[HKEY_LOCAL_MACHINE\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\${id}]\r\n` +
    Object.entries(valores)
      .map(([n, v]) => `"${n}"="${v.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"\r\n`)
      .join('') +
    '\r\n'
  const registro = join(pasta, 'gog.reg')
  escrever(
    registro,
    '\ufeffWindows Registry Editor Version 5.00\r\n\r\n' +
      '[HKEY_LOCAL_MACHINE\\SOFTWARE\\WOW6432Node\\GOG.com\\Games]\r\n\r\n' +
      chave('111', { gameName: 'Vale É "II"', path: vale, dependsOn: '' }) +
      chave('112', { gameName: 'Trilha do Vale', path: vale, dependsOn: '111' }) +
      chave('222', { gameName: 'Antigo', path: antigo, exe: join(antigo, 'antigo.exe') }) +
      chave('333', { gameName: 'Apagado', path: join(jogos, 'nada') }) +
      chave('444', { gameName: 'Sem Programa', path: antigo }),
    'utf16le'
  )
  return registro
}
