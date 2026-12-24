/**
 * Servidor TURN: repassa a chamada de quem não consegue uma conexão direta ou quer ocultar o IP. É o
 * que o WebRTC espera em `iceServers`.
 */
export interface Rele {
  urls: string[]
  username: string
  credential: string
}

const ENDERECO = /^(?:turn:)?([a-z0-9.-]+)(?::(\d{1,5}))?$/i

/** Nulo enquanto faltar algum dado. Um endereço estranho falha na hora, e não na chamada de alguém. */
export function lerRele(ler: (nome: string) => string | undefined): Rele | null {
  const endereco = ler('TURN_ENDERECO')?.trim()
  const username = ler('TURN_USERNAME')?.trim()
  const credential = ler('TURN_PASSWORD')?.trim()
  if (!endereco || !username || !credential) return null
  const [, servidor, porta = '3478'] = ENDERECO.exec(endereco) ?? []
  if (!servidor) {
    console.error('TURN_ENDERECO precisa ser servidor:porta.')
    return null
  }
  // Algumas redes bloqueiam UDP.
  return { urls: ['udp', 'tcp'].map((por) => `turn:${servidor}:${porta}?transport=${por}`), username, credential }
}
