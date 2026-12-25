import { expect, it } from 'vitest'
import { enderecoDaMusica } from '../src/compartilhado/musica'
import { abrirRoteiro, lerDoLinux, lerDoWindows } from '../src/main/spotify'

const FAIXA = 'a1B2c3D4e5F6g7H8i9J0k1'
const doLinux = (id: string, situacao = 'Playing', artistas = ['Os Faróis', 'Ana']) =>
  JSON.stringify({
    type: 'a{sv}',
    data: [
      {
        PlaybackStatus: { type: 's', data: situacao },
        Metadata: {
          type: 'a{sv}',
          data: {
            'mpris:trackid': { type: 'o', data: id },
            'xesam:title': { type: 's', data: 'Maré' },
            'xesam:artist': { type: 'as', data: artistas }
          }
        }
      }
    ]
  })
const doWindows = (dados: unknown) => Buffer.from(JSON.stringify(dados)).toString('base64') + '\r'

it('lê a música do Linux, sem anúncios, podcasts, arquivos do computador nem pausas', () => {
  const mare = { nome: 'Maré', artista: 'Os Faróis, Ana', faixa: FAIXA }
  expect(lerDoLinux(doLinux(`/com/spotify/track/${FAIXA}`))).toEqual(mare)
  expect(lerDoLinux(doLinux(`spotify:track:${FAIXA}`))).toEqual(mare)
  expect(lerDoLinux(doLinux(`/com/spotify/track/${FAIXA}`, 'Paused'))).toBeNull()
  expect(lerDoLinux(doLinux(`/com/spotify/track/${FAIXA}`, 'Playing', []))).toBeNull()
  for (const tipo of ['ad', 'episode', 'local']) {
    expect(lerDoLinux(doLinux(`/com/spotify/${tipo}/${FAIXA}`))).toBeNull()
  }
})

it('lê a música do Windows, sem anúncios', () => {
  expect(lerDoWindows(doWindows({ nome: 'Maré', artista: 'Os Faróis' }))).toEqual({ nome: 'Maré', artista: 'Os Faróis', faixa: null })
  expect(lerDoWindows(doWindows({ nome: 'Advertisement', artista: '' }))).toBeNull()
  expect(lerDoWindows(doWindows({ nome: 'Ouça sem pausas', artista: 'Spotify' }))).toBeNull()
  expect(lerDoWindows(doWindows(null))).toBeNull()
})

it.runIf(process.platform === 'win32')('pergunta aos controles de mídia do Windows', { timeout: 60_000 }, async () => {
  const roteiro = abrirRoteiro()
  let erros = ''
  roteiro.stderr.on('data', (erro) => (erros += erro))
  const linha = await new Promise<string>((pronto) => {
    roteiro.stdout.once('data', (dados) => pronto(String(dados)))
    roteiro.once('close', () => pronto(''))
  })
  roteiro.kill()
  expect(erros).toBe('')
  // Sem o Spotify aberto, a primeira resposta é que nada toca.
  expect(Buffer.from(linha, 'base64').toString()).toBe('null')
})

it('abre só endereços do Spotify', () => {
  expect(enderecoDaMusica({ nome: 'x', artista: 'y', faixa: FAIXA })).toBe(`https://open.spotify.com/track/${FAIXA}`)
  expect(enderecoDaMusica({ nome: 'Maré/?', artista: 'Os Faróis', faixa: '../../x' })).toBe(
    'https://open.spotify.com/search/Mar%C3%A9%2F%3F%20Os%20Far%C3%B3is'
  )
})
