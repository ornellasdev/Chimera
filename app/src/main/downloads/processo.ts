import { MotorDeTorrents, type Motor } from './motor'

/** Pedido do processo principal: o nome da ação e os dados dela. */
export interface Pedido {
  numero: number
  acao: keyof Motor
  dados: unknown[]
}

export type Resposta = { numero: number; valor: unknown } | { numero: number; codigo: string }

// Os torrents trazem dados de desconhecidos, então ficam longe da biblioteca e da conta da pessoa.
const porta = process.parentPort
const motor = new MotorDeTorrents({
  aoAvisar: (aviso) => porta.postMessage({ aviso }),
  semRedeAberta: process.env.KYMERA_TORRENT_FECHADO === '1'
})

porta.on('message', async ({ data }) => {
  const { numero, acao, dados } = data as Pedido
  try {
    const valor = await (motor[acao] as (...dados: unknown[]) => Promise<unknown>).apply(motor, dados)
    porta.postMessage({ numero, valor } satisfies Resposta)
  } catch (erro) {
    const codigo = (erro as { code?: unknown }).code
    porta.postMessage({ numero, codigo: typeof codigo === 'string' ? codigo : 'DESCONHECIDO' } satisfies Resposta)
  }
})
