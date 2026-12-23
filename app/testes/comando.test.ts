import { describe, expect, it } from 'vitest'
import { limparAmbiente, montarComando, sugerirNome } from '../src/main/comando'

describe('montarComando', () => {
  it('abre direto no Windows, na pasta do jogo', () => {
    expect(montarComando('C:\\Jogos\\Hades\\Hades.exe', 'win32')).toEqual({
      programa: 'C:\\Jogos\\Hades\\Hades.exe',
      argumentos: [],
      pasta: 'C:\\Jogos\\Hades'
    })
  })
})

it('sugere um nome legível', () => {
  expect(sugerirNome('/jogos/Super_Tux-Kart.AppImage', 'linux')).toBe('Super Tux Kart')
  expect(sugerirNome('C:\\Jogos\\Celeste.exe', 'win32')).toBe('Celeste')
})

it('limpa o ambiente do AppImage', () => {
  const limpo = limparAmbiente({
    APPDIR: '/tmp/.mount_x',
    APPIMAGE: '/c.AppImage',
    PATH: '/tmp/.mount_x/usr/bin:/usr/bin',
    LD_LIBRARY_PATH: '/tmp/.mount_x/usr/lib',
    HOME: '/home/a'
  })
  expect(limpo).toEqual({ PATH: '/usr/bin', HOME: '/home/a' })
})
