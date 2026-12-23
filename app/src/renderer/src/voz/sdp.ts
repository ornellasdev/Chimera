/** Bits por segundo do que é enviado. O gasto da Cloudflare depende destes limites. */
export const TAXAS = { voz: 40_000, som: 128_000, tela: 2_500_000 } as const

/** Sem fala, quase nada é enviado. */
export const OPUS_DA_VOZ = 'usedtx=1'
export const OPUS_DO_SOM = `stereo=1;sprop-stereo=1;maxaveragebitrate=${TAXAS.som}`

/** Acrescenta parâmetros do Opus nas faixas com estes `mid`. O navegador não tem outro jeito de pedir estéreo. */
export function ajustarOpus(sdp: string, porMid: Record<string, string>): string {
  const [inicio = '', ...faixas] = sdp.split(/(?=^m=)/m)
  return (
    inicio +
    faixas
      .map((faixa) => {
        const mid = /^a=mid:(\S+)/m.exec(faixa)?.[1]
        const extra = mid !== undefined && Object.hasOwn(porMid, mid) ? porMid[mid] : undefined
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
