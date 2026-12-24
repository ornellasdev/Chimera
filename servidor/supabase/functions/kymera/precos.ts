const API = 'https://api.isthereanydeal.com'
const ESPERA_MS = 10_000
/** A Steam responde direto ao aplicativo, com as edições e em português. */
const STEAM = 61

export interface Oferta {
  loja: string
  centavos: number
  /** Sem o desconto. */
  cheio: number
  desconto: number
  /** Código da moeda. Nem toda loja vende em reais. */
  moeda: string
  /** Onde a chave da loja é ativada, como `Steam`, ou `null` se ela não disser. */
  ativa: string | null
  endereco: string
}

export interface Precos {
  /** Preços no Brasil, do menor para o maior, com os que estão em reais primeiro. */
  ofertas(appId: string): Promise<Oferta[]>
}

const texto = (valor: unknown) => (typeof valor === 'string' && valor.trim() ? valor.trim() : null)
const centavos = (preco: any): number | null => (Number.isSafeInteger(preco?.amountInt) ? preco.amountInt : null)

function lerOferta(oferta: any): Oferta | null {
  const preco = centavos(oferta?.price)
  const loja = texto(oferta?.shop?.name)
  const endereco = texto(oferta?.url)
  if (preco === null || !loja || !endereco?.startsWith('https://') || oferta.shop.id === STEAM) return null
  return {
    loja,
    centavos: preco,
    cheio: centavos(oferta.regular) ?? preco,
    desconto: Number(oferta.cut) || 0,
    moeda: texto(oferta.price.currency) ?? 'BRL',
    ativa: texto(oferta.drm?.[0]?.name),
    endereco
  }
}

/** Compara lojas autorizadas pelo IsThereAnyDeal. A chave é grátis e fica só no servidor. */
export function criarPrecos(chave: string, buscar: typeof fetch = fetch): Precos {
  const pedir = async (caminho: string, parametros: Record<string, string>, corpo?: unknown): Promise<any> => {
    const resposta = await buscar(`${API}${caminho}?${new URLSearchParams(parametros)}`, {
      method: corpo ? 'POST' : 'GET',
      headers: { 'ITAD-API-Key': chave, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(ESPERA_MS)
    })
    if (!resposta.ok) throw new Error(`IsThereAnyDeal: resposta ${resposta.status}`)
    return resposta.json()
  }
  return {
    async ofertas(appId) {
      const { found, game } = await pedir('/games/lookup/v1', { appid: appId })
      if (!found || !game?.id) return []
      const [achado] = await pedir('/games/prices/v3', { country: 'BR' }, [game.id])
      const lista: any[] = achado?.deals ?? []
      return lista
        .map(lerOferta)
        .filter((o) => o !== null)
        .sort((a, b) => Number(a.moeda !== 'BRL') - Number(b.moeda !== 'BRL') || a.centavos - b.centavos)
    }
  }
}
