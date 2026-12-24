/** Bits por segundo do que é enviado a cada pessoa. */
export const TAXAS = { voz: 40_000, som: 128_000, tela: 2_500_000 } as const
/** Cada pessoa recebe a sua cópia da tela, então todas juntas dividem este limite. */
const TELAS_JUNTAS = 8_000_000

export const taxaDaTela = (quantosVeem: number) => Math.min(TAXAS.tela, Math.round(TELAS_JUNTAS / Math.max(quantosVeem, 1)))

/** Sem fala, quase nada é enviado. */
export const OPUS_DA_VOZ = 'usedtx=1'
export const OPUS_DO_SOM = `stereo=1;sprop-stereo=1;maxaveragebitrate=${TAXAS.som}`

/**
 * Acrescenta parâmetros do Opus a cada faixa, na ordem em que elas aparecem. O navegador não tem outro
 * jeito de pedir estéreo.
 */
export function ajustarOpus(sdp: string, porFaixa: (string | null)[]): string {
  const [inicio = '', ...faixas] = sdp.split(/(?=^m=)/m)
  return (
    inicio +
    faixas
      .map((faixa, i) => {
        const extra = porFaixa[i]
        const opus = /^a=rtpmap:(\d+) opus\/48000/im.exec(faixa)?.[1]
        if (!extra || !opus) return faixa
        const fmtp = new RegExp(`^(a=fmtp:${opus} [^\\r\\n]*)`, 'm')
        return fmtp.test(faixa)
          ? faixa.replace(fmtp, `$1;${extra}`)
          : faixa.replace(/^(a=rtpmap:\d+ opus\/48000[^\r\n]*)/im, `$1\r\na=fmtp:${opus} ${extra}`)
      })
      .join('')
  )
}

const CAMINHO = /^a=candidate:.* typ (\w+).*\r?\n/gm

/**
 * Deixa só os caminhos que passam pelo servidor no meio, sem o endereço de quem está atrás dele. O
 * navegador já deveria fazer isso, e esta é a garantia de que o IP não sai daqui. Nulo se não sobrar
 * nenhum caminho.
 */
export function ocultarIp(sdp: string): string | null {
  const limpo = sdp
    .replace(CAMINHO, (linha, tipo) => (tipo === 'relay' ? linha : ''))
    .replace(/ raddr \S+ rport \d+/g, ' raddr 0.0.0.0 rport 0')
    // O endereço principal da faixa não é usado quando há caminhos.
    .replace(/^c=IN IP[46] \S+/gm, 'c=IN IP4 0.0.0.0')
    .replace(/^a=rtcp:\d+ IN IP[46] \S+/gm, 'a=rtcp:9 IN IP4 0.0.0.0')
  return /^a=candidate:/m.test(limpo) ? limpo : null
}
