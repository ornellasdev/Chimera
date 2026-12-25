const API = 'https://api.gg.deals/v1/prices/by-steam-app-id/'
const SITE = 'https://gg.deals/'
const ESPERA_MS = 10_000

export interface Oferta {
  loja: string
  centavos: number
  /** Sem o desconto. */
  cheio: number
  desconto: number
  /** Código da moeda. */
  moeda: string
  endereco: string
}

export interface Precos {
  /** O menor preço no Brasil entre as lojas oficiais, a Steam inclusive. Vazio se não houver nenhum. */
  ofertas(appId: string): Promise<Oferta[]>
}

/**
 * Pergunta ao GG.deals, que é grátis para uso não comercial. Ele pede crédito com link em toda tela que mostre
 * o preço, e que o botão leve à página dele. Os revendedores de chaves (`currentKeyshops`) ficam de fora.
 */
export function criarPrecos(chaveSalva: string, buscar: typeof fetch = fetch): Precos {
  // Um espaço ou uma quebra de linha copiados junto invalidam a chave.
  const chave = chaveSalva.trim()
  return {
    async ofertas(appId) {
      const parametros = new URLSearchParams({ ids: appId, region: 'br', key: chave })
      // O erro de rede traz o endereço, com a chave, e não pode ir para o registro.
      const resposta = await buscar(`${API}?${parametros}`, { signal: AbortSignal.timeout(ESPERA_MS) }).catch(() => {
        throw new Error('GG.deals: sem resposta')
      })
      if (!resposta.ok) {
        // O motivo diz se a chave não vale ou se o limite acabou.
        const motivo = await resposta.json().then((r: any) => r?.data?.message, () => null)
        const texto = typeof motivo === 'string' ? `: ${motivo.replaceAll(chave, '[chave]').slice(0, 200)}` : ''
        throw new Error(`GG.deals: resposta ${resposta.status}${texto}`)
      }
      const { success, data } = (await resposta.json()) as any
      if (!success) throw new Error('GG.deals: pedido recusado')
      const jogo = data?.[appId]
      const valor = jogo?.prices?.currentRetail
      const centavos = Math.round(Number(valor) * 100)
      const moeda = jogo?.prices?.currency
      if (typeof valor !== 'string' || !valor || !Number.isSafeInteger(centavos) || centavos < 0) return []
      if (typeof moeda !== 'string' || !/^[A-Z]{3}$/.test(moeda) || !String(jogo.url).startsWith(SITE)) return []
      return [{ loja: 'GG.deals', centavos, cheio: centavos, desconto: 0, moeda, endereco: jogo.url }]
    }
  }
}
