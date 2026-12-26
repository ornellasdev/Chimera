import { Capacitor, CapacitorHttp } from '@capacitor/core'

const ESPERA_MS = 40_000

/**
 * Faz o pedido pelo Android, porque o servidor do Kymera e a Steam não aceitam pedidos de uma
 * página. Fora do celular, nos testes, usa o navegador.
 */
export async function buscar(url: string, opcoes: RequestInit = {}): Promise<Response> {
  if (!Capacitor.isNativePlatform()) return fetch(url, opcoes)
  if (opcoes.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  const { status, data, headers } = await CapacitorHttp.request({
    url,
    method: opcoes.method ?? 'GET',
    headers: opcoes.headers as Record<string, string> | undefined,
    data: opcoes.body as string | undefined,
    connectTimeout: ESPERA_MS,
    readTimeout: ESPERA_MS
  })
  if (opcoes.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  const semCorpo = status === 204 || status === 205 || status === 304
  const corpo = semCorpo ? null : typeof data === 'string' ? data : JSON.stringify(data)
  return new Response(corpo, { status, headers })
}
