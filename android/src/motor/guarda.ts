/** Onde o aplicativo guarda o que já recebeu, para abrir sem esperar a internet. */
export interface Guarda {
  ler<T>(chave: string): Promise<T | null>
  gravar(chave: string, valor: unknown): Promise<void>
  apagar(chave: string): Promise<void>
}

const TABELA = 'dados'

const esperar = <T>(pedido: IDBRequest<T>) =>
  new Promise<T>((resolver, rejeitar) => {
    pedido.onsuccess = () => resolver(pedido.result)
    pedido.onerror = () => rejeitar(pedido.error)
  })

/** Banco do próprio aplicativo. As conquistas passam do limite do `localStorage`. */
export function criarGuarda(): Guarda {
  let banco: Promise<IDBDatabase> | null = null
  const tabela = async (modo: IDBTransactionMode) => {
    if (!banco) {
      const pedido = indexedDB.open('kymera', 1)
      pedido.onupgradeneeded = () => pedido.result.createObjectStore(TABELA)
      banco = esperar(pedido).catch((erro) => {
        banco = null
        throw erro
      })
    }
    return (await banco).transaction(TABELA, modo).objectStore(TABELA)
  }
  return {
    ler: async (chave) => (await esperar((await tabela('readonly')).get(chave))) ?? null,
    gravar: async (chave, valor) => void (await esperar((await tabela('readwrite')).put(valor, chave))),
    apagar: async (chave) => void (await esperar((await tabela('readwrite')).delete(chave)))
  }
}
