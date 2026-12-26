import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import {
  ACOES_DA_ADMINISTRACAO,
  ACOES_DA_PROTECAO,
  ACOES_DAS_PARTIDAS,
  ACOES_DA_PAGINA,
  ACOES_DA_TELA,
  ACOES_DA_VOZ,
  ACOES_DO_RETRO,
  ACOES_DOS_ANEXOS,
  ACOES_DOS_MODS,
  ACOES_DOS_PERFIS,
  ACOES_DOS_SAVES,
  ACOES_DOS_SERVIDORES,
  CANAIS,
  type ApiDaAdministracao,
  type ApiDaProtecao,
  type ApiDasPartidas,
  type ApiDaPagina,
  type ApiDaTela,
  type ApiDaVoz,
  type ApiDoRetro,
  type ApiDosAnexos,
  type ApiDosMods,
  type ApiDosPerfis,
  type ApiDosSaves,
  type ApiDosServidores,
  type ApiKymera
} from '../compartilhado/api'
import { ACOES_DO_OVERLAY, type ApiDoOverlay } from '../compartilhado/overlay'

function ouvir<T>(canal: string, avisar: (dados: T) => void): () => void {
  const receber = (_: IpcRendererEvent, dados: T) => avisar(dados)
  ipcRenderer.on(canal, receber)
  return () => ipcRenderer.off(canal, receber)
}

const anexos = Object.fromEntries(
  ACOES_DOS_ANEXOS.map((acao) => [acao, (...dados: unknown[]) => ipcRenderer.invoke(CANAIS.anexos, acao, ...dados)])
) as unknown as ApiDosAnexos

const servidores = Object.fromEntries(
  ACOES_DOS_SERVIDORES.map((acao) => [
    acao,
    (...dados: unknown[]) => ipcRenderer.invoke(CANAIS.servidores, acao, ...dados)
  ])
) as unknown as ApiDosServidores

const voz = Object.fromEntries(
  ACOES_DA_VOZ.map((acao) => [acao, (...dados: unknown[]) => ipcRenderer.invoke(CANAIS.voz, acao, ...dados)])
) as unknown as ApiDaVoz

const tela = Object.fromEntries(
  ACOES_DA_TELA.map((acao) => [acao, (...dados: unknown[]) => ipcRenderer.invoke(CANAIS.tela, acao, ...dados)])
) as unknown as ApiDaTela

const overlay = Object.fromEntries(
  ACOES_DO_OVERLAY.map((acao) => [acao, (...dados: unknown[]) => ipcRenderer.invoke(CANAIS.overlay, acao, ...dados)])
) as unknown as ApiDoOverlay

const saves = Object.fromEntries(
  ACOES_DOS_SAVES.map((acao) => [acao, (...dados: unknown[]) => ipcRenderer.invoke(CANAIS.saves, acao, ...dados)])
) as unknown as ApiDosSaves

const retro = Object.fromEntries(
  ACOES_DO_RETRO.map((acao) => [acao, (...dados: unknown[]) => ipcRenderer.invoke(CANAIS.retro, acao, ...dados)])
) as unknown as ApiDoRetro

const pagina = Object.fromEntries(
  ACOES_DA_PAGINA.map((acao) => [acao, (...dados: unknown[]) => ipcRenderer.invoke(CANAIS.pagina, acao, ...dados)])
) as unknown as ApiDaPagina

const mods = Object.fromEntries(
  ACOES_DOS_MODS.map((acao) => [acao, (...dados: unknown[]) => ipcRenderer.invoke(CANAIS.mods, acao, ...dados)])
) as unknown as ApiDosMods


const administracao = Object.fromEntries(
  ACOES_DA_ADMINISTRACAO.map((acao) => [
    acao,
    (...dados: unknown[]) => ipcRenderer.invoke(CANAIS.administracao, acao, ...dados)
  ])
) as unknown as ApiDaAdministracao

const protecao = Object.fromEntries(
  ACOES_DA_PROTECAO.map((acao) => [acao, (...dados: unknown[]) => ipcRenderer.invoke(CANAIS.protecao, acao, ...dados)])
) as unknown as ApiDaProtecao

const perfis = Object.fromEntries(
  ACOES_DOS_PERFIS.map((acao) => [acao, (...dados: unknown[]) => ipcRenderer.invoke(CANAIS.perfis, acao, ...dados)])
) as unknown as ApiDosPerfis

const partidas = Object.fromEntries(
  ACOES_DAS_PARTIDAS.map((acao) => [acao, (...dados: unknown[]) => ipcRenderer.invoke(CANAIS.partidas, acao, ...dados)])
) as unknown as ApiDasPartidas

const api: ApiKymera = {
  infoApp: () => ipcRenderer.invoke(CANAIS.infoApp),
  mudarIdioma: (idioma) => ipcRenderer.invoke(CANAIS.mudarIdioma, idioma),
  alternarTelaCheia: () => ipcRenderer.invoke(CANAIS.telaCheia),
  listarJogos: () => ipcRenderer.invoke(CANAIS.listarJogos),
  escolherExecutavel: () => ipcRenderer.invoke(CANAIS.escolherExecutavel),
  escolherPastaDoJogo: () => ipcRenderer.invoke(CANAIS.escolherPastaDoJogo),
  escolherRom: () => ipcRenderer.invoke(CANAIS.escolherRom),
  verEmuladores: () => ipcRenderer.invoke(CANAIS.verEmuladores),
  escolherEmulador: () => ipcRenderer.invoke(CANAIS.escolherEmulador),
  escolherNucleo: () => ipcRenderer.invoke(CANAIS.escolherNucleo),
  adicionarJogo: (nome, executavel, como) => ipcRenderer.invoke(CANAIS.adicionarJogo, nome, executavel, como),
  renomearJogo: (id, nome) => ipcRenderer.invoke(CANAIS.renomearJogo, id, nome),
  removerJogo: (id) => ipcRenderer.invoke(CANAIS.removerJogo, id),
  favoritarJogo: (id, favorito) => ipcRenderer.invoke(CANAIS.favoritarJogo, id, favorito),
  abrirJogo: (id) => ipcRenderer.invoke(CANAIS.abrirJogo, id),
  importarJogos: () => ipcRenderer.invoke(CANAIS.importarJogos),
  aoMudarJogos: (avisar) => ouvir(CANAIS.jogosMudaram, avisar),
  verConquistas: (id) => ipcRenderer.invoke(CANAIS.verConquistas, id),
  verColecao: () => ipcRenderer.invoke(CANAIS.verColecao),
  aoMudarColecao: (avisar) => ouvir(CANAIS.colecaoMudou, avisar),
  verCarregamento: () => ipcRenderer.invoke(CANAIS.verCarregamento),
  aoMudarCarregamento: (avisar) => ouvir(CANAIS.carregamentoMudou, avisar),
  verConta: () => ipcRenderer.invoke(CANAIS.verConta),
  entrar: (provedor) => ipcRenderer.invoke(CANAIS.entrar, provedor),
  pedirCodigoEmail: (email, humano) => ipcRenderer.invoke(CANAIS.pedirCodigoEmail, email, humano),
  entrarComEmail: (numero) => ipcRenderer.invoke(CANAIS.entrarComEmail, numero),
  juntarContas: () => ipcRenderer.invoke(CANAIS.juntarContas),
  desligarLogin: (provedor) => ipcRenderer.invoke(CANAIS.desligarLogin, provedor),
  escolherNome: (nome) => ipcRenderer.invoke(CANAIS.escolherNome, nome),
  editarPerfil: (mudancas) => ipcRenderer.invoke(CANAIS.editarPerfil, mudancas),
  cancelarEntrada: () => ipcRenderer.invoke(CANAIS.cancelarEntrada),
  sair: () => ipcRenderer.invoke(CANAIS.sair),
  aoMudarConta: (avisar) => ouvir(CANAIS.contaMudou, avisar),
  verAmigos: () => ipcRenderer.invoke(CANAIS.verAmigos),
  aoMudarAmigos: (avisar) => ouvir(CANAIS.amigosMudaram, avisar),
  aoReceberPedido: (avisar) => ouvir(CANAIS.pedidoChegou, avisar),
  aoAbrirAmigos: (avisar) => ouvir(CANAIS.abrirAmigos, avisar),
  adicionarAmigo: (codigo) => ipcRenderer.invoke(CANAIS.adicionarAmigo, codigo),
  aceitarAmigo: (id) => ipcRenderer.invoke(CANAIS.aceitarAmigo, id),
  desfazerAmigo: (id) => ipcRenderer.invoke(CANAIS.desfazerAmigo, id),
  copiarCodigo: () => ipcRenderer.invoke(CANAIS.copiarCodigo),
  trocarCodigo: () => ipcRenderer.invoke(CANAIS.trocarCodigo),
  mudarModo: (modo) => ipcRenderer.invoke(CANAIS.mudarModo, modo),
  mostrarMusica: (mostrar) => ipcRenderer.invoke(CANAIS.mostrarMusica, mostrar),
  ouvirMusica: (musica) => ipcRenderer.invoke(CANAIS.ouvirMusica, musica),
  apagarDadosDeAmigos: () => ipcRenderer.invoke(CANAIS.apagarDadosDeAmigos),
  verConversas: () => ipcRenderer.invoke(CANAIS.verConversas),
  aoMudarConversas: (avisar) => ouvir(CANAIS.conversasMudaram, avisar),
  lerConversa: (amigo, antes) => ipcRenderer.invoke(CANAIS.lerConversa, amigo, antes),
  enviarMensagem: (amigo, mensagem, chave) => ipcRenderer.invoke(CANAIS.enviarMensagem, amigo, mensagem, chave),
  marcarLida: (amigo, ate) => ipcRenderer.invoke(CANAIS.marcarLida, amigo, ate),
  apagarMensagem: (id) => ipcRenderer.invoke(CANAIS.apagarMensagem, id),
  reagirNaConversa: (mensagem, emoji, por) => ipcRenderer.invoke(CANAIS.reagirNaConversa, mensagem, emoji, por),
  anexos,
  aoMudarAnexos: (avisar) => ouvir(CANAIS.anexosMudaram, avisar),
  servidores,
  aoMudarServidores: (avisar) => ouvir(CANAIS.servidoresMudaram, avisar),
  pegarConvite: () => ipcRenderer.invoke(CANAIS.pegarConvite),
  aoReceberConvite: (avisar) => ouvir(CANAIS.conviteChegou, avisar),
  partidas,
  aoMudarPartidas: (avisar) => ouvir(CANAIS.partidasMudaram, avisar),
  aoMudarPartida: (avisar) => ouvir(CANAIS.partidaMudou, avisar),
  pegarPartida: () => ipcRenderer.invoke(CANAIS.pegarPartida),
  aoReceberPartida: (avisar) => ouvir(CANAIS.partidaChegou, avisar),
  aoMudarCanal: (avisar) => ouvir(CANAIS.canalMudou, avisar),
  voz,
  tela,
  aoMudarVoz: (avisar) => ouvir(CANAIS.vozMudou, avisar),
  aoAvisarVoz: (avisar) => ouvir(CANAIS.vozAvisou, avisar),
  overlay,
  aoMudarOverlay: (avisar) => ouvir(CANAIS.overlayMudou, avisar),
  aoMudarVezDoOverlay: (avisar) => ouvir(CANAIS.overlayVez, avisar),
  aoPedirNoOverlay: (avisar) => ouvir(CANAIS.overlayPediu, avisar),
  aoSinalizarOverlay: (avisar) => ouvir(CANAIS.overlaySinalizou, avisar),
  copiarTexto: (texto) => ipcRenderer.invoke(CANAIS.copiarTexto, texto),
  administracao,
  protecao,
  perfis,
  pagina,
  mods,
  retro,
  aoMudarRetro: (avisar) => ouvir(CANAIS.retroMudou, avisar),
  saves,
  aoMudarSaves: (avisar) => ouvir(CANAIS.savesMudaram, avisar),
  aoAbrirConversa: (avisar) => ouvir(CANAIS.abrirConversa, avisar),
  aoAbrirSaves: (avisar) => ouvir(CANAIS.abrirSaves, avisar),
  verAtualizacao: () => ipcRenderer.invoke(CANAIS.verAtualizacao),
  procurarAtualizacao: () => ipcRenderer.invoke(CANAIS.procurarAtualizacao),
  baixarAtualizacao: () => ipcRenderer.invoke(CANAIS.baixarAtualizacao),
  instalarAtualizacao: () => ipcRenderer.invoke(CANAIS.instalarAtualizacao),
  aoMudarAtualizacao: (avisar) => ouvir(CANAIS.atualizacaoMudou, avisar),
  verNovidades: () => ipcRenderer.invoke(CANAIS.verNovidades),
  novidadesVistas: () => ipcRenderer.invoke(CANAIS.novidadesVistas)
}

contextBridge.exposeInMainWorld('kymera', api)
