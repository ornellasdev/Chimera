import { expect, it, vi } from 'vitest'
import { acompanhar } from '../src/renderer/src/acompanhar'

it('não troca um aviso novo pela leitura que chegou atrasada', async () => {
  let responder = (_: string) => {}
  let avisar = (_: string) => {}
  const receber = vi.fn()
  const comecar = () =>
    acompanhar<string>(
      () => new Promise((pronto) => (responder = pronto)),
      (ouvinte) => {
        avisar = ouvinte
        return () => {}
      },
      receber
    )

  comecar()
  avisar('novo')
  responder('antigo')
  await Promise.resolve()
  expect(receber.mock.calls).toEqual([['novo']])

  receber.mockClear()
  comecar()
  responder('primeiro')
  await Promise.resolve()
  avisar('segundo')
  expect(receber.mock.calls).toEqual([['primeiro'], ['segundo']])

  receber.mockClear()
  comecar()()
  responder('depois de fechar')
  await Promise.resolve()
  expect(receber).not.toHaveBeenCalled()
})
