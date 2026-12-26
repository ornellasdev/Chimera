import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import type { Idioma } from '@app/compartilhado/idioma'
import type { Musica } from '@app/compartilhado/musica'
import type { Firebase } from '@app/main/conversas'

export interface JogoAbertoNoCelular {
  ligado: boolean
  /** A pessoa deu o "Acesso ao uso" ao Kymera nas configurações do Android. */
  permitido: boolean
  /** Está invisível no computador, então os amigos não veem o jogo. */
  invisivel: boolean
}

export interface MusicaNoCelular {
  ligado: boolean
  /** O Spotify já mandou algum aviso. Sem nenhum, falta a pessoa ligar a opção dentro dele. */
  ouviu: boolean
  /** Está invisível no computador, então os amigos não veem a música. */
  invisivel: boolean
  tocando: Musica | null
}

export interface JogoDaPlayStore {
  pacote: string
  nome: string
  /** Imagem em `data:`. */
  icone: string
}

export interface LembreteDePartida {
  codigo: string
  titulo: string
  jogo: string
  quando: number
}

export interface QualidadeDaCaptura {
  /** O lado menor da imagem, em pontos. */
  altura: number
  quadros: number
}

/** O que só o Android faz. A parte nativa está em `nativo/`, em `CelularPlugin.java`. */
export interface Celular {
  /** O idioma das notificações. */
  mudarIdioma(dados: { idioma: Idioma }): Promise<void>
  /** A sessão fica cifrada com uma chave do Android Keystore. */
  lerSessao(): Promise<{ sessao: string | null }>
  gravarSessao(dados: { sessao: string }): Promise<void>
  apagarSessao(): Promise<void>
  /** Abre no aplicativo dono do endereço, ou no navegador. */
  abrirFora(dados: { endereco: string }): Promise<void>
  /** Só os jogos instalados pela Play Store. */
  listarJogos(): Promise<{ jogos: JogoDaPlayStore[] }>
  abrirJogo(dados: { pacote: string }): Promise<void>
  verJogoAberto(): Promise<JogoAbertoNoCelular>
  /** Um serviço nativo passa a dizer ao servidor qual jogo está aberto. */
  ligarJogoAberto(dados: { servidor: string }): Promise<void>
  desligarJogoAberto(): Promise<void>
  pedirAcessoAoUso(): Promise<void>
  verMusica(): Promise<MusicaNoCelular>
  /** Um serviço nativo passa a ouvir o Spotify e a dizer ao servidor qual música toca. */
  ligarMusica(dados: { servidor: string }): Promise<void>
  desligarMusica(): Promise<void>
  addListener(evento: 'musicaMudou', avisar: () => void): Promise<PluginListenerHandle>
  /** Registra o celular no Firebase, para receber mensagens com o Kymera fechado. */
  ligarAvisos(dados: { servidor: string; firebase: Firebase }): Promise<void>
  /** A pessoa deixou o Kymera mostrar notificações. */
  verAvisos(): Promise<{ permitidos: boolean }>
  /** Mostra a pergunta do Android, que para de aparecer depois de uma recusa. */
  pedirAvisos(): Promise<{ permitidos: boolean }>
  configurarAvisos(): Promise<void>
  /** Troca os lembretes de partida, que tocam 10 minutos antes. `quando` é a hora da partida, em milissegundos. */
  marcarLembretes(dados: { lembretes: LembreteDePartida[] }): Promise<void>
  /** Pede o microfone e segura a chamada aberta enquanto a pessoa usa outro aplicativo. */
  comecarChamada(dados: { sala: string }): Promise<void>
  terminarChamada(): Promise<void>
  /** O celular está no modo silencioso ou só vibra. O som das telas não respeita isso sozinho. */
  verSilencioso(): Promise<{ silencioso: boolean }>
  /** O Android pergunta o que transmitir. As imagens chegam por `window.telaDoCelular`. */
  capturarTela(qualidade: QualidadeDaCaptura): Promise<{ aceitou: boolean }>
  mudarTela(qualidade: QualidadeDaCaptura): Promise<void>
  pararTela(): Promise<void>
  /** Encolhe o Kymera para uma janela pequena, por cima dos outros aplicativos. */
  abrirJanelinha(tamanho: { largura: number; altura: number }): Promise<void>
  /** A pessoa voltou para o Kymera inteiro, ou fechou a janela pequena. */
  addListener(evento: 'janelinhaFechou', avisar: () => void): Promise<PluginListenerHandle>
  /** A pessoa tocou em "Sair" na notificação da chamada. */
  addListener(evento: 'sairDaChamada', avisar: () => void): Promise<PluginListenerHandle>
  /** A captura acabou: a pessoa parou pela barra do Android, ou ele a encerrou. */
  addListener(evento: 'telaParou', avisar: () => void): Promise<PluginListenerHandle>
  /** Baixa o APK da versão nova e avisa o andamento em `progresso`. */
  baixarVersao(dados: { endereco: string }): Promise<void>
  addListener(evento: 'progresso', avisar: (dados: { porcento: number }) => void): Promise<PluginListenerHandle>
  podeInstalar(): Promise<{ pode: boolean }>
  pedirParaInstalar(): Promise<void>
  /** Só termina se falhar. Quando dá certo, o Android fecha o Kymera. */
  instalarVersao(): Promise<void>
}

const CHAVE_DE_TESTE = 'sessao-de-teste'

export const celular = registerPlugin<Celular>('Celular', {
  // Só nos testes de tela, com uma sessão de mentira.
  web: () => ({
    mudarIdioma: async () => {},
    lerSessao: async () => ({ sessao: localStorage.getItem(CHAVE_DE_TESTE) }),
    gravarSessao: async ({ sessao }: { sessao: string }) => localStorage.setItem(CHAVE_DE_TESTE, sessao),
    apagarSessao: async () => localStorage.removeItem(CHAVE_DE_TESTE),
    abrirFora: async ({ endereco }: { endereco: string }) => void window.open(endereco),
    listarJogos: async () => ({ jogos: JSON.parse(localStorage.getItem('jogos-de-teste') ?? '[]') }),
    abrirJogo: async () => {},
    verJogoAberto: async () => ({ ligado: false, permitido: false, invisivel: false }),
    ligarJogoAberto: async () => {},
    desligarJogoAberto: async () => {},
    pedirAcessoAoUso: async () => {},
    verMusica: async () => JSON.parse(localStorage.getItem('musica-de-teste') ?? '{"ligado":false,"ouviu":false,"invisivel":false,"tocando":null}'),
    ligarMusica: async () => {
      const tocando = { nome: 'Maré alta', artista: 'Os Faróis', faixa: null }
      localStorage.setItem('musica-de-teste', JSON.stringify({ ligado: true, ouviu: true, invisivel: false, tocando }))
    },
    desligarMusica: async () => localStorage.removeItem('musica-de-teste'),
    ligarAvisos: async () => {},
    verAvisos: async () => ({ permitidos: true }),
    pedirAvisos: async () => ({ permitidos: true }),
    configurarAvisos: async () => {},
    marcarLembretes: async () => {},
    comecarChamada: async () => {},
    terminarChamada: async () => {},
    verSilencioso: async () => ({ silencioso: localStorage.getItem('silencioso-de-teste') !== null }),
    capturarTela: async () => ({ aceitou: false }),
    mudarTela: async () => {},
    pararTela: async () => {},
    abrirJanelinha: async () => {},
    baixarVersao: async () => {},
    addListener: async () => ({ remove: async () => {} }),
    podeInstalar: async () => ({ pode: true }),
    pedirParaInstalar: async () => {},
    instalarVersao: async () => {}
  })
})
