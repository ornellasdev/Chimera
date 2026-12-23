const ESPERA_MS = 10_000
const DIA_MS = 86_400_000

export interface Descricao {
  type: 'offer' | 'answer'
  sdp: string
}

export type Faixa =
  | { location: 'local'; mid: string; trackName: string }
  | { location: 'remote'; sessionId: string; trackName: string }

export interface RespostaDeFaixas {
  sessionDescription?: Descricao
  tracks: { mid?: string; trackName?: string; sessionId?: string; errorCode?: string }[]
}

/** Onde o som e a imagem das chamadas se encontram. */
export interface Estudio {
  criarSessao(): Promise<string>
  /** Publica faixas de quem pede, ou começa a receber as de outra pessoa. */
  abrirFaixas(sessao: string, faixas: Faixa[], oferta?: Descricao): Promise<RespostaDeFaixas>
  responder(sessao: string, resposta: Descricao): Promise<void>
  fecharFaixas(sessao: string, mids: string[], oferta: Descricao): Promise<RespostaDeFaixas>
  /** Corta tudo o que a conexão envia e recebe. */
  encerrar(sessao: string): Promise<void>
  /** Bytes que a conta inteira gastou nos últimos 31 dias. */
  verUso(): Promise<number>
}

export interface ChavesDoEstudio {
  aplicativo: string
  segredo: string
  /** Conta na Cloudflare e uma chave que só lê as estatísticas dela. */
  conta: string
  leitura: string
}

/** Só existe com as quatro chaves: sem ver o gasto, não haveria como parar antes da cobrança. */
export function lerChavesDoEstudio(ler: (nome: string) => string | undefined): ChavesDoEstudio | null {
  const aplicativo = ler('VOZ_APLICATIVO')
  const segredo = ler('VOZ_SEGREDO')
  const conta = ler('CLOUDFLARE_CONTA')
  const leitura = ler('CLOUDFLARE_LEITURA')
  return aplicativo && segredo && conta && leitura ? { aplicativo, segredo, conta, leitura } : null
}

/** Cloudflare Realtime: https://developers.cloudflare.com/realtime/sfu/ */
export function criarEstudio(chaves: ChavesDoEstudio, buscar: typeof fetch = fetch): Estudio {
  const base = `https://rtc.live.cloudflare.com/v1/apps/${chaves.aplicativo}/sessions`
  async function pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
    const resposta = await buscar(base + caminho, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${chaves.segredo}`,
        ...(corpo !== undefined && { 'Content-Type': 'application/json' })
      },
      ...(corpo !== undefined && { body: JSON.stringify(corpo) }),
      signal: AbortSignal.timeout(ESPERA_MS)
    })
    const dados: any = await resposta.json().catch(() => null)
    if (!resposta.ok || !dados || dados.errorCode) {
      throw new Error(`Cloudflare, ${metodo} ${caminho.split('/').slice(2).join('/')}: ${resposta.status} ${dados?.errorCode ?? ''}`)
    }
    return dados
  }
  const da = (sessao: string) => `/${encodeURIComponent(sessao)}`

  return {
    criarSessao: async () => (await pedir<{ sessionId: string }>('POST', '/new')).sessionId,
    abrirFaixas: (sessao, tracks, sessionDescription) =>
      pedir('POST', `${da(sessao)}/tracks/new`, { tracks, ...(sessionDescription && { sessionDescription }) }),
    responder: async (sessao, sessionDescription) => void (await pedir('PUT', `${da(sessao)}/renegotiate`, { sessionDescription })),
    fecharFaixas: (sessao, mids, sessionDescription) =>
      pedir('PUT', `${da(sessao)}/tracks/close`, { tracks: mids.map((mid) => ({ mid })), sessionDescription, force: false }),
    async encerrar(sessao) {
      const { tracks } = await pedir<RespostaDeFaixas>('GET', da(sessao))
      const abertas = tracks.flatMap(({ mid }) => (mid === undefined ? [] : [{ mid }]))
      if (abertas.length > 0) await pedir('PUT', `${da(sessao)}/tracks/close`, { tracks: abertas, force: true })
    },
    async verUso() {
      const dia = (atras: number) => new Date(Date.now() - atras * DIA_MS).toISOString().slice(0, 10)
      const filtro = 'limit: 1, filter: { date_geq: $de, date_leq: $ate }'
      const resposta = await buscar('https://api.cloudflare.com/client/v4/graphql', {
        method: 'POST',
        headers: { Authorization: `Bearer ${chaves.leitura}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `query ($conta: string!, $de: Date!, $ate: Date!) { viewer { accounts(filter: { accountTag: $conta }) {
            voz: callsUsageAdaptiveGroups(${filtro}) { sum { egressBytes } }
            turn: callsTurnUsageAdaptiveGroups(${filtro}) { sum { egressBytes } }
          } } }`,
          variables: { conta: chaves.conta, de: dia(30), ate: dia(0) }
        }),
        signal: AbortSignal.timeout(ESPERA_MS)
      })
      const dados: any = await resposta.json()
      const conta = dados.data?.viewer?.accounts?.[0]
      if (!resposta.ok || dados.errors?.length || !conta) throw new Error(`Cloudflare, uso: resposta ${resposta.status}`)
      // Sem nenhum uso, a lista vem vazia.
      return [conta.voz, conta.turn].reduce((soma, [grupo]) => soma + (grupo?.sum.egressBytes ?? 0), 0)
    }
  }
}
