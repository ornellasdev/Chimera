import { definirIdioma, ehIdioma, localidade } from '../../compartilhado/idioma'

// Precisa ser a primeira importação de cada janela: muitos textos são lidos assim que os outros arquivos carregam.
const escolhido = new URLSearchParams(location.search).get('idioma')
if (ehIdioma(escolhido)) definirIdioma(escolhido)
document.documentElement.lang = localidade()
