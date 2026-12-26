import { mudarIdioma } from './idioma'
import '@fontsource-variable/figtree'
import '@app/renderer/src/conversas.css'
import '@app/renderer/src/sala.css'
import './estilo.css'
import '@app/renderer/src/entrada.css'
import '@app/renderer/src/atualizar.css'
import '@app/renderer/src/perfil.css'
import '@app/renderer/src/carregando.css'
import './saves.css'
import '@app/renderer/src/administracao.css'
import '@app/renderer/src/protecao.css'
import './protecao.css'
import '@app/renderer/src/verificado.css'
import '@app/renderer/src/partidas.css'
import '@app/renderer/src/mini-perfil.css'
import '@app/renderer/src/jogo.css'
import '@app/renderer/src/retro.css'
import './jogo.css'
import { App as Aplicativo } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { ApiKymera } from '@app/compartilhado/api'
import { version } from '../../app/package.json'
import historicoEmIngles from '../../app/build/historico.en.md?raw'
import historico from '../../app/build/historico.md?raw'
import notasEmIngles from '../../app/build/novidades.en.md?raw'
import notas from '../../app/build/novidades.md?raw'
import { idioma } from '@app/compartilhado/idioma'
import { convitesNoTexto } from '@app/compartilhado/convite'
import { partidasNoTexto } from '@app/compartilhado/partida'
import { lerItens, lerVersoes } from '@app/compartilhado/novidades'
import { traduzirMensagem } from '@app/compartilhado/mensagens'
import { App } from './App'
import { INTERVALO_PROCURA_MS } from '@app/main/atualizacao'
import { criarMotorDeAtualizacao } from './motor/atualizacao'
import { celular } from './motor/celular'
import { criarGuarda } from './motor/guarda'
import { Motor } from './motor/motor'
import { buscar } from './motor/rede'
import { traduzirRespostas } from './motor/respostas'
import { aplicarFundo } from './fundo'

aplicarFundo()

let falhar: ((erro: string) => void) | null = null
let pedirParaJuntar: (() => void) | null = null
let abrirConversa: ((amigo: string, atender: boolean) => void) | null = null
let abrirAmigos: (() => void) | null = null
let falhaPendente: string | null = null
let juntarPendente = false
let conversaPendente: [string, boolean] | null = null
let amigosPendente = false

const motor = traduzirRespostas(new Motor({
  servidor: 'https://kymera.ornsoft.com.br/api',
  guarda: criarGuarda(),
  celular,
  buscar,
  abrirPagina: (url) => Browser.open({ url, toolbarColor: '#0c0e13' }),
  mudarIdioma,
  aoFalhar: (erro) => {
    const traduzido = traduzirMensagem(erro)
    if (falhar) falhar(traduzido)
    else falhaPendente = traduzido
  },
  aoPrecisarJuntar: () => {
    if (pedirParaJuntar) pedirParaJuntar()
    else juntarPendente = true
  },
  versao: version,
  novidades: lerItens(idioma() === 'en' ? notasEmIngles : notas),
  anteriores: lerVersoes(idioma() === 'en' ? historicoEmIngles : historico),
  atualizador: criarMotorDeAtualizacao({ versao: version, celular, buscar }),
  visivel: () => document.visibilityState === 'visible'
}))

// As telas e os componentes que vêm de `app/` usam só a parte da API que o celular tem.
window.kymera = motor as unknown as ApiKymera

/** A volta do login, o link de um convite ou de uma partida, ou o toque em uma notificação. */
const receberEndereco = (url: string) => {
  const [convite] = convitesNoTexto(url)
  if (convite) return motor.receberConvite(convite)
  const [partida] = partidasNoTexto(url)
  if (partida) return motor.receberPartida(partida)
  if (url === 'br.com.ornsoft.kymera:/amigos') {
    if (abrirAmigos) abrirAmigos()
    else amigosPendente = true
    return
  }
  const dados = url.startsWith('br.com.ornsoft.kymera:/conversa?') ? new URL(url).searchParams : null
  const amigo = dados?.get('amigo')
  if (amigo) {
    const atender = dados?.get('atender') === '1'
    if (abrirConversa) abrirConversa(amigo, atender)
    else conversaPendente = [amigo, atender]
  } else void motor.receberRetorno(url)
}
void Aplicativo.addListener('appUrlOpen', ({ url }) => receberEndereco(url))
void Aplicativo.getLaunchUrl().then((aberto) => {
  if (aberto) receberEndereco(aberto.url)
})
void Browser.addListener('browserFinished', () => motor.paginaFechada())
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void motor.aoVoltar()
  else motor.aoEsconder()
})
void motor.aoVoltar()
setInterval(() => {
  if (document.visibilityState === 'visible') void motor.procurarAtualizacaoDeNovo()
}, INTERVALO_PROCURA_MS)

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <App
      motor={motor}
      aoOuvirFalhas={(ouvir) => {
        falhar = ouvir
        if (falhaPendente !== null) {
          const erro = falhaPendente
          falhaPendente = null
          ouvir(erro)
        }
        return () => {
          if (falhar === ouvir) falhar = null
        }
      }}
      aoOuvirConversa={(ouvir) => {
        abrirConversa = ouvir
        if (conversaPendente !== null) {
          const [amigo, atender] = conversaPendente
          conversaPendente = null
          ouvir(amigo, atender)
        }
        return () => {
          if (abrirConversa === ouvir) abrirConversa = null
        }
      }}
      aoOuvirAmigos={(ouvir) => {
        abrirAmigos = ouvir
        if (amigosPendente) {
          amigosPendente = false
          ouvir()
        }
        return () => {
          if (abrirAmigos === ouvir) abrirAmigos = null
        }
      }}
      aoOuvirJuntar={(ouvir) => {
        pedirParaJuntar = ouvir
        if (juntarPendente) {
          juntarPendente = false
          ouvir()
        }
        return () => {
          if (pedirParaJuntar === ouvir) pedirParaJuntar = null
        }
      }}
    />
  </StrictMode>
)
