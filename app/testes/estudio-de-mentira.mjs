/**
 * Faz o papel da Cloudflare nas chamadas, dentro de uma página à parte: recebe a voz de quem usa o
 * aplicativo e devolve a voz e a tela de uma pessoa de mentira, por WebRTC de verdade. `rodar` executa
 * um código nessa página.
 */
export async function criarEstudio(rodar) {
  await rodar(`(${preparar})()`)
  return { pedir: (acao, dados) => rodar(`estudio.${acao}(${JSON.stringify(dados ?? {})})`) }
}

/** Uma janela escondida do próprio aplicativo de computador. */
export async function janelaEscondida(app) {
  await app.evaluate(async ({ BrowserWindow }) => {
    globalThis.estudio = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } })
    await globalThis.estudio.loadURL('about:blank')
  })
  return (codigo) => app.evaluate((_, c) => globalThis.estudio.webContents.executeJavaScript(c), codigo)
}

function preparar() {
  let pc
  /** A última trilha de som que chegou. */
  let ultima
  const completa = async (tipo) => {
    await pc.setLocalDescription(await pc[tipo]())
    while (pc.iceGatheringState !== 'complete') await new Promise((pronto) => setTimeout(pronto, 20))
    return pc.localDescription.sdp
  }
  const som = () => {
    const contexto = new AudioContext()
    const tom = contexto.createOscillator()
    const saida = contexto.createMediaStreamDestination()
    tom.frequency.value = 1000
    tom.connect(saida)
    tom.start()
    void contexto.resume()
    return saida.stream.getAudioTracks()[0]
  }
  const imagem = () => {
    const quadro = Object.assign(document.createElement('canvas'), { width: 640, height: 360 })
    const pincel = quadro.getContext('2d')
    let vez = 0
    setInterval(() => {
      pincel.fillStyle = vez++ % 2 ? '#7bf3bb' : '#a58bff'
      pincel.fillRect(0, 0, 640, 360)
    }, 100)
    return quadro.captureStream(10).getVideoTracks()[0]
  }
  const aceitar = async (oferta) => {
    await pc.setRemoteDescription({ type: 'offer', sdp: oferta })
    return { resposta: await completa('createAnswer') }
  }
  window.estudio = {
    entrar({ oferta }) {
      pc?.close()
      pc = new RTCPeerConnection()
      // O navegador só decodifica o que alguém usa.
      pc.ontrack = ({ track }) => {
        if (track.kind === 'audio') ultima = track
        const saida = document.createElement(track.kind)
        saida.srcObject = new MediaStream([track])
        void saida.play()
      }
      return aceitar(oferta)
    },
    async ouvir({ faixas }) {
      const envios = faixas.map((faixa) => ({
        ...faixa,
        envio: pc.addTransceiver(faixa.faixa === 'tela' ? imagem() : som(), { direction: 'sendonly' })
      }))
      const oferta = await completa('createOffer')
      return { oferta, faixas: envios.map(({ envio, ...faixa }) => ({ ...faixa, mid: envio.mid })) }
    },
    async resposta({ sdp }) {
      await pc.setRemoteDescription({ type: 'answer', sdp })
      return { ok: true }
    },
    tela: ({ oferta }) => aceitar(oferta),
    fechar: ({ oferta }) => aceitar(oferta),
    /** Quanto som e quantos quadros chegaram de quem usa o aplicativo. */
    async recebido() {
      const dados = [...(await pc.getStats()).values()].filter((d) => d.type === 'inbound-rtp')
      const somar = (campo) => dados.reduce((total, d) => total + (d[campo] ?? 0), 0)
      return { som: somar('totalAudioEnergy'), quadros: somar('framesDecoded') }
    },
    /** O volume de um tom na última trilha de som, em decibéis. */
    async ultimoSom({ tom }) {
      const contexto = new AudioContext()
      const medidor = contexto.createAnalyser()
      medidor.fftSize = 8192
      contexto.createMediaStreamSource(new MediaStream([ultima])).connect(medidor)
      await new Promise((pronto) => setTimeout(pronto, 600))
      const volumes = new Float32Array(medidor.frequencyBinCount)
      medidor.getFloatFrequencyData(volumes)
      const meio = Math.round((tom / contexto.sampleRate) * medidor.fftSize)
      void contexto.close()
      return Math.max(...volumes.slice(meio - 2, meio + 3), -200)
    }
  }
}
