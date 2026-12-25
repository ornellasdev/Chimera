import { createHash } from 'node:crypto'
import { createServer } from 'node:http'

const LIMITE = 15 * 1024 ** 3

/** Imita a parte do Google Drive que o Kymera usa. Dois arquivos nunca têm a mesma hora. */
export async function criarDrive() {
  /** Todos os arquivos, inclusive os da lixeira. */
  const arquivos = new Map()
  const envios = new Map()
  const drive = { arquivos, falhas: [], pedidos: [], email: 'ana@exemplo.com' }
  let hora = 0
  const criar = (dados, conteudo = Buffer.alloc(0)) => {
    const arquivo = {
      ...dados,
      id: `arquivo-${arquivos.size + 1}`,
      createdTime: new Date((hora = Math.max(hora + 1, Date.now()))).toISOString(),
      size: String(conteudo.length),
      sha256Checksum: createHash('sha256').update(conteudo).digest('hex'),
      trashed: false,
      conteudo
    }
    arquivos.set(arquivo.id, arquivo)
    return arquivo
  }
  const servidor = createServer(async (pedido, resposta) => {
    const url = new URL(pedido.url, 'http://127.0.0.1')
    resposta.setHeader('Access-Control-Allow-Origin', '*')
    resposta.setHeader('Access-Control-Allow-Headers', '*, Authorization')
    resposta.setHeader('Access-Control-Allow-Methods', '*')
    const json = (dados, status = 200) =>
      resposta.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(dados))
    if (pedido.method === 'OPTIONS') return resposta.end()
    const partes = []
    for await (const parte of pedido) partes.push(parte)
    const corpo = Buffer.concat(partes)
    if (pedido.headers.authorization !== 'Bearer acesso-certo') return json({ error: { code: 401 } }, 401)
    const caminho = `${pedido.method} ${url.pathname}`
    drive.pedidos.push(caminho)
    // O teste escolhe qual pedido falha, e como.
    const falha = drive.falhas.findIndex((f) => caminho.includes(f.em))
    if (falha >= 0) {
      const [{ status, motivo }] = drive.falhas.splice(falha, 1)
      return json({ error: { code: status, errors: [{ reason: motivo }] } }, status)
    }

    if (url.pathname === '/drive/v3/about') {
      const usados = [...arquivos.values()].reduce((soma, a) => soma + a.conteudo.length, 0)
      return json({ user: { emailAddress: drive.email }, storageQuota: { limit: String(LIMITE), usage: String(usados) } })
    }
    if (url.pathname.startsWith('/envio/')) {
      const dados = envios.get(url.pathname)
      envios.delete(url.pathname)
      return dados ? json(criar(dados, corpo)) : json({}, 404)
    }
    if (url.pathname === '/upload/drive/v3/files') {
      const destino = `/envio/${envios.size + arquivos.size}`
      envios.set(destino, JSON.parse(corpo))
      return resposta.writeHead(200, { Location: `http://${pedido.headers.host}${destino}` }).end()
    }
    if (url.pathname === '/drive/v3/files') {
      if (pedido.method === 'POST') return json(criar(JSON.parse(corpo)))
      const [, valor] = url.searchParams.get('q').match(/key='kymera' and value='(\w+)'/)
      return json({ files: [...arquivos.values()].filter((a) => !a.trashed && a.appProperties?.kymera === valor) })
    }
    const [, trocado] = url.pathname.match(/^\/upload\/drive\/v3\/files\/([^/]+)$/) ?? []
    if (trocado) {
      const arquivo = arquivos.get(trocado)
      if (!arquivo) return json({ error: { code: 404 } }, 404)
      arquivo.conteudo = corpo
      return json({ id: trocado })
    }
    const [, id, acao] = url.pathname.match(/^\/drive\/v3\/files\/([^/]+)(\/copy)?$/) ?? []
    const arquivo = arquivos.get(id)
    if (!arquivo) return json({ error: { code: 404 } }, 404)
    if (acao) return json(criar(JSON.parse(corpo), arquivo.conteudo))
    if (pedido.method === 'PATCH') {
      const { appProperties, ...resto } = JSON.parse(corpo)
      Object.assign(arquivo, resto, { appProperties: { ...arquivo.appProperties, ...appProperties } })
      return json({ id })
    }
    resposta.end(arquivo.conteudo)
  })
  await new Promise((pronto) => servidor.listen(0, '127.0.0.1', pronto))
  return Object.assign(drive, {
    endereco: `http://127.0.0.1:${servidor.address().port}`,
    /** Cópias que a pessoa vê, da mais antiga para a mais nova. */
    copias: () => [...arquivos.values()].filter((a) => !a.trashed && a.appProperties?.kymera === 'save'),
    /** Repete uma cópia como se outro computador a tivesse feito depois de ver todas as que existem. */
    repetirEm(pc, { appProperties, conteudo, ...dados }) {
      const ate = new Date(hora).toISOString()
      return criar({ ...dados, appProperties: { ...appProperties, computador: pc, pc, ate } }, conteudo)
    },
    fechar() {
      servidor.close()
      servidor.closeAllConnections()
    }
  })
}
