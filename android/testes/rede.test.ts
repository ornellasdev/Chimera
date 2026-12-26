import { describe, expect, it, vi } from 'vitest'

const requestMock = vi.fn()

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  CapacitorHttp: { request: (...args: unknown[]) => requestMock(...args) }
}))

import { buscar } from '../src/motor/rede'

describe('rede', () => {
  it('retorna Response sem corpo para status 204 preservando cabeçalhos', async () => {
    requestMock.mockResolvedValueOnce({ status: 204, data: '', headers: { 'x-teste': 'ok' } })
    const resposta = await buscar('https://kymera.exemplo/api/teste')
    expect(resposta.status).toBe(204)
    expect(resposta.headers.get('x-teste')).toBe('ok')
    expect(await resposta.text()).toBe('')
  })

  it('recusa pedido já cancelado pelo AbortSignal', async () => {
    requestMock.mockClear()
    const controle = new AbortController()
    controle.abort()
    await expect(buscar('https://kymera.exemplo/api/teste', { signal: controle.signal })).rejects.toMatchObject({
      name: 'AbortError'
    })
    expect(requestMock).not.toHaveBeenCalled()
  })
})
