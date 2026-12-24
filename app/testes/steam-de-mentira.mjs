import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** Imagem de 1 × 1 pixel. */
const CAPA = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
)
const CONTA = 12345678
const STEAM_ID = (76561197960265728n + BigInt(CONTA)).toString()

const manifesto = (appId, nome, estado = 4) =>
  `"AppState"\n{\n\t"appid"\t\t"${appId}"\n\t"name"\t\t"${nome}"\n\t"StateFlags"\t\t"${estado}"\n` +
  `\t"installdir"\t\t"Jogo ${appId}"\n}\n`

/** Cria em `pasta` os arquivos que a Steam deixa no computador. */
export function criarSteam(pasta) {
  const raiz = join(pasta, 'Steam')
  const segunda = join(pasta, 'Disco 2')
  const escapar = (caminho) => caminho.replaceAll('\\', '\\\\')
  const arquivos = {
    [join(raiz, 'steamapps/libraryfolders.vdf')]:
      `"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"${escapar(raiz)}"\n\t}\n` +
      `\t"1"\n\t{\n\t\t"path"\t\t"${escapar(segunda)}"\n\t}\n` +
      `\t"2"\n\t{\n\t\t"path"\t\t"${escapar(join(pasta, 'desconectado'))}"\n\t}\n}\n`,
    [join(raiz, 'steamapps/appmanifest_100.acf')]: manifesto(100, 'Farol'),
    [join(raiz, 'steamapps/appmanifest_300.acf')]: manifesto(300, 'Pela Metade', 1026),
    [join(raiz, 'steamapps/appmanifest_400.acf')]: manifesto(400, 'Proton Experimental'),
    [join(raiz, 'steamapps/appmanifest_500.acf')]: '"AppState"\n{\n\t"appid"',
    [join(segunda, 'steamapps/appmanifest_200.acf')]: manifesto(200, 'Dunas \\"II\\"'),
    [join(raiz, 'config/loginusers.vdf')]:
      `"users"\n{\n\t"76561197960265729"\n\t{\n\t\t"MostRecent"\t\t"0"\n\t}\n` +
      `\t"${STEAM_ID}"\n\t{\n\t\t"MostRecent"\t\t"1"\n\t}\n}\n`,
    [join(raiz, `userdata/${CONTA}/config/localconfig.vdf`)]:
      '"UserLocalConfigStore"\n{\n"Software"\n{\n"Valve"\n{\n"Steam"\n{\n"apps"\n{\n' +
      '"100"\n{\n"LastPlayed"\t"1767323045"\n"Playtime"\t"150"\n}\n}\n}\n}\n}\n}\n',
    [join(raiz, 'appcache/librarycache/100/a1b2c3/library_600x900.jpg')]: CAPA,
    [join(raiz, 'appcache/librarycache/100/d4e5f6/library_hero.jpg')]: CAPA
  }
  for (const [arquivo, conteudo] of Object.entries(arquivos)) {
    mkdirSync(dirname(arquivo), { recursive: true })
    writeFileSync(arquivo, conteudo)
  }
  return raiz
}
