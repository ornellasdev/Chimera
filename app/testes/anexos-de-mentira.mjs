import { deflateSync } from 'node:zlib'
import { desenharImagem } from './paginas-de-mentira.mjs'

/** Uma foto em PNG, com uma cor para cada tom. */
export function fazerPng(largura, altura, tom = 0) {
  const linhas = Buffer.alloc((largura * 3 + 1) * altura)
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      const sol = Math.hypot(x - largura * 0.7, y - altura * 0.35) < altura * 0.16
      const [r, g, b] = sol ? [255, 236, 190] : [90 + tom + (y / altura) * 120, 70 + (x / largura) * 60, 170 - tom / 2 - (y / altura) * 90]
      linhas.set([r, g, b], y * (largura * 3 + 1) + 1 + x * 3)
    }
  }
  const cabecalho = Buffer.alloc(13)
  cabecalho.writeUInt32BE(largura, 0)
  cabecalho.writeUInt32BE(altura, 4)
  cabecalho.set([8, 2], 8)
  const parte = (tipo, dados) => {
    const corpo = Buffer.concat([Buffer.from(tipo), dados])
    const [antes, depois] = [Buffer.alloc(4), Buffer.alloc(4)]
    antes.writeUInt32BE(dados.length)
    depois.writeUInt32BE(crc(corpo))
    return Buffer.concat([antes, corpo, depois])
  }
  const comeco = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  return Buffer.concat([comeco, parte('IHDR', cabecalho), parte('IDAT', deflateSync(linhas, { level: 1 })), parte('IEND', Buffer.alloc(0))])
}

function crc(bytes) {
  let soma = ~0
  for (const byte of bytes) {
    soma ^= byte
    for (let i = 0; i < 8; i++) soma = (soma >>> 1) ^ (soma & 1 ? 0xedb88320 : 0)
  }
  return ~soma >>> 0
}

/** O menor GIF que existe, como arquivo para enviar. */
export const GIF_PEQUENO = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')

const imagem = (base64) => `data:${base64.startsWith('R0lG') ? 'image/gif' : 'image/webp'};base64,${base64}`

/** Imita o lugar das imagens, que o servidor guarda antes da mensagem. */
export function criarAnexos() {
  const guardadas = new Map()
  return {
    /** O que chegou, em ordem. */
    recebidas: [],
    /** Faz a próxima imagem falhar. */
    falhar: false,
    guardar({ imagem, previa }) {
      if (this.falhar) {
        this.falhar = false
        return { erro: 'Não deu para guardar a imagem agora. Tente de novo.' }
      }
      const id = `00000000-0000-4000-8000-${String(guardadas.size).padStart(12, '0')}`
      guardadas.set(id, { imagem, previa })
      this.recebidas.push({ imagem, previa })
      return { id }
    },
    /** O que a mensagem mostra a quem lê. */
    ler: ({ imagens, gif }) => ({
      ...(imagens?.length && {
        imagens: imagens.map((id) => {
          const { imagem: inteira, previa } = guardadas.get(id)
          return { id, largura: 1600, altura: 900, endereco: imagem(inteira), previa: imagem(previa ?? inteira) }
        })
      }),
      ...(gif && { gif })
    })
  }
}

/** Imita a busca do KLIPY. "nada" não acha nada, e "falhe" derruba o serviço. */
export function buscarNoKlipy(endereco) {
  const { pathname, searchParams } = new URL(endereco)
  const busca = searchParams.get('q') ?? 'do momento'
  if (!pathname.startsWith('/api/v1/chave-do-klipy/gifs/') || busca === 'falhe') return null
  const pagina = Number(searchParams.get('page'))
  const data = busca === 'nada' ? [] : Array.from({ length: 24 }, (_, i) => {
    const [largura, altura] = [[498, 280], [320, 320], [498, 372], [280, 498]][(i * 7) % 4]
    const arquivo = (nome, escala) => {
      const lados = { width: Math.round(largura * escala), height: Math.round(altura * escala), size: 1000 }
      return { webp: { url: `https://static.klipy.com/ii/${encodeURIComponent(busca)}-${pagina}-${i}/${nome}.webp?ct=g`, ...lados } }
    }
    return {
      id: i,
      slug: `${pagina}-${i}`,
      title: `${busca} ${(pagina - 1) * 24 + i + 1}`,
      type: 'gif',
      file: { hd: arquivo('hd', 2), md: arquivo('md', 1), sm: arquivo('sm', 0.5), xs: arquivo('xs', 0.25) }
    }
  })
  return { result: true, data: { data, current_page: pagina, per_page: 24, has_next: pagina < 3 && data.length > 0 } }
}

export const desenharGif = (endereco) => desenharImagem(new URL(endereco).pathname.split('/')[2])
