import { definirIdioma, ehIdioma, idioma, idiomaDoSistema, localidade, type Idioma } from '@app/compartilhado/idioma'
import { celular } from './motor/celular'

// Precisa ser a primeira importação do aplicativo: muitos textos são lidos assim que os outros arquivos carregam.
const CHAVE = 'idioma'

/** Quem usava o Kymera antes do inglês continua em português. Quem chega agora começa no idioma do celular. */
async function primeiroIdioma(): Promise<Idioma> {
  const jaUsava = (await indexedDB.databases()).some(({ name }) => name === 'kymera')
  return jaUsava ? 'pt' : idiomaDoSistema(navigator.language)
}

async function guardar(novo: Idioma): Promise<void> {
  localStorage.setItem(CHAVE, novo)
  await celular.mudarIdioma({ idioma: novo })
}

const escolhido = localStorage.getItem(CHAVE)
if (ehIdioma(escolhido)) definirIdioma(escolhido)
else {
  definirIdioma(await primeiroIdioma().catch((): Idioma => 'pt'))
  void guardar(idioma())
}
document.documentElement.lang = localidade()

/** Guarda o idioma e abre o Kymera de novo, já nele. */
export async function mudarIdioma(novo: Idioma): Promise<void> {
  if (novo === idioma()) return
  await guardar(novo)
  location.reload()
}
