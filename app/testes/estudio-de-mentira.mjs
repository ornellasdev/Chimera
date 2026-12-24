/**
 * O aparelho de outra pessoa da chamada, dentro de uma página à parte: recebe a voz e a tela de quem usa
 * o aplicativo e devolve as suas, por WebRTC de verdade. `rodar` executa um código nessa página.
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
  let canal
  /** A última trilha de som que chegou. */
  let ultima
  /** A última qualidade que a outra pessoa pediu. */
  let pedida = null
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
  window.estudio = {
    /** Responde a quem chama, com a voz de um tom, e pede a tela dele. */
    async oferta({ sdp }) {
      pc?.close()
      pc = new RTCPeerConnection()
      canal = pc.createDataChannel('kymera', { negotiated: true, id: 0 })
      // O navegador só decodifica o que alguém usa.
      pc.ontrack = ({ track }) => {
        if (track.kind === 'audio') ultima = track
        const saida = document.createElement(track.kind)
        saida.srcObject = new MediaStream([track])
        void saida.play()
      }
      await pc.setRemoteDescription({ type: 'offer', sdp })
      const [voz, tela] = pc.getTransceivers().map((faixa) => Object.assign(faixa, { direction: 'sendrecv' }))
      await voz.sender.replaceTrack(som())
      canal.onopen = () => canal.send('{"ver":true}')
      canal.onmessage = ({ data }) => {
        const { ver, qualidade } = JSON.parse(data)
        if (qualidade) pedida = qualidade
        if (ver !== undefined) void tela.sender.replaceTrack(ver ? imagem() : null)
      }
      await pc.setLocalDescription()
      while (pc.iceGatheringState !== 'complete') await new Promise((pronto) => setTimeout(pronto, 20))
      return pc.localDescription.sdp
    },
    /** Quanto som e quantos quadros chegaram de quem usa o aplicativo. */
    async recebido() {
      const dados = [...((await pc?.getStats()) ?? new Map()).values()].filter((d) => d.type === 'inbound-rtp')
      const somar = (campo) => dados.reduce((total, d) => total + (d[campo] ?? 0), 0)
      const altura = Math.max(0, ...dados.map((d) => Math.min(d.frameWidth ?? 0, d.frameHeight ?? 0)))
      return { som: somar('totalAudioEnergy'), quadros: somar('framesDecoded'), altura, fps: somar('framesPerSecond') }
    },
    async pedida() {
      return pedida
    },
    /** Pede a tela com outra qualidade, como quem assiste. */
    async pedirQualidade(qualidade) {
      canal.send(JSON.stringify({ qualidade }))
      canal.send('{"ver":true}')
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
