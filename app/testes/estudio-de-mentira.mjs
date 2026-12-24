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
  /** A conexão com quem usa o aplicativo, por pessoa da sala. */
  const pessoas = new Map()
  const caio = () => pessoas.values().next().value
  /** Até quando a internet de quem fala aqui não responde. */
  let volta = 0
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
  /** Uma paisagem com o sol andando. A cor diz de quem é. */
  const imagem = (cor) => {
    const quadro = Object.assign(document.createElement('canvas'), { width: 640, height: 360 })
    const pincel = quadro.getContext('2d')
    const ceu = pincel.createLinearGradient(0, 0, 0, 260)
    ceu.addColorStop(0, '#241b4b')
    ceu.addColorStop(1, cor)
    let vez = 0
    setInterval(() => {
      pincel.fillStyle = ceu
      pincel.fillRect(0, 0, 640, 360)
      pincel.fillStyle = '#ffe3a1'
      pincel.beginPath()
      pincel.arc((vez++ * 4) % 640, 190, 34, 0, 7)
      pincel.fill()
      pincel.fillStyle = '#12241f'
      pincel.fillRect(0, 240, 640, 120)
    }, 100)
    return quadro.captureStream(10).getVideoTracks()[0]
  }
  window.estudio = {
    /** Responde a quem chama. O primeiro a ser chamado fala um tom e pede a tela e a câmera. */
    async oferta({ sdp, de }) {
      while (Date.now() < volta) await new Promise((pronto) => setTimeout(pronto, 100))
      pessoas.get(de)?.pc.close()
      const primeiro = pessoas.size === 0 || caio() === pessoas.get(de)
      const pc = new RTCPeerConnection()
      const canal = pc.createDataChannel('kymera', { negotiated: true, id: 0 })
      const pessoa = { pc, canal, ultima: null, pedida: null, efeito: null }
      pessoas.set(de, pessoa)
      // O navegador só decodifica o que alguém usa.
      pc.ontrack = ({ track }) => {
        if (track.kind === 'audio') pessoa.ultima = track
        const saida = document.createElement(track.kind)
        saida.srcObject = new MediaStream([track])
        void saida.play()
      }
      await pc.setRemoteDescription({ type: 'offer', sdp })
      const [voz, tela, , camera] = pc.getTransceivers().map((faixa) => Object.assign(faixa, { direction: 'sendrecv' }))
      if (primeiro) await voz.sender.replaceTrack(som())
      canal.onopen = () => {
        if (!primeiro) return
        canal.send('{"camera":{"altura":null,"quadros":null}}')
        canal.send('{"ver":true}')
      }
      canal.onmessage = ({ data }) => {
        const pedido = JSON.parse(data)
        if (pedido.efeito) pessoa.efeito = pedido.efeito
        if (pedido.qualidade) pessoa.pedida = pedido.qualidade
        if ('camera' in pedido) void camera.sender.replaceTrack(pedido.camera ? imagem('#8a5bd6') : null)
        if ('ver' in pedido) void tela.sender.replaceTrack(pedido.ver ? imagem(primeiro ? '#e08a4a' : '#3f9fd8') : null)
      }
      await pc.setLocalDescription()
      while (pc.iceGatheringState !== 'complete') await new Promise((pronto) => setTimeout(pronto, 20))
      return pc.localDescription.sdp
    },
    /** Quanto som chegou de quem usa o aplicativo, e as imagens da tela e da câmera. */
    async recebido() {
      const { pc } = caio() ?? {}
      const dados = [...((await pc?.getStats()) ?? new Map()).values()].filter((d) => d.type === 'inbound-rtp')
      const daFaixa = (qual) => dados.find((d) => d.mid === pc.getTransceivers()[qual].mid) ?? {}
      const somar = (lista, campo) => lista.reduce((total, d) => total + (d[campo] ?? 0), 0)
      const tela = pc ? daFaixa(1) : {}
      return {
        som: somar(dados, 'totalAudioEnergy'),
        quadros: tela.framesDecoded ?? 0,
        altura: Math.min(tela.frameWidth ?? 0, tela.frameHeight ?? 0),
        fps: tela.framesPerSecond ?? 0,
        daCamera: pc ? (daFaixa(3).framesDecoded ?? 0) : 0
      }
    },
    async pedida() {
      return caio().pedida
    },
    /** O último efeito sonoro que chegou aqui. */
    async efeito() {
      return caio().efeito
    },
    async tocarEfeito(efeito) {
      caio().canal.send(JSON.stringify({ efeito }))
    },
    /** A conexão cai, e a pessoa continua na sala. */
    async cair({ segundos }) {
      volta = Date.now() + segundos * 1000
      caio().pc.close()
    },
    /** Pede a tela com outra qualidade, como quem assiste. */
    async pedirQualidade(qualidade) {
      caio().canal.send(JSON.stringify({ qualidade }))
      caio().canal.send('{"ver":true}')
    },
    /** O volume de um tom na última trilha de som, em decibéis. */
    async ultimoSom({ tom }) {
      const contexto = new AudioContext()
      const medidor = contexto.createAnalyser()
      medidor.fftSize = 8192
      contexto.createMediaStreamSource(new MediaStream([caio().ultima])).connect(medidor)
      await new Promise((pronto) => setTimeout(pronto, 600))
      const volumes = new Float32Array(medidor.frequencyBinCount)
      medidor.getFloatFrequencyData(volumes)
      const meio = Math.round((tom / contexto.sampleRate) * medidor.fftSize)
      void contexto.close()
      return Math.max(...volumes.slice(meio - 2, meio + 3), -200)
    }
  }
}
