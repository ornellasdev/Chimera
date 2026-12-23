import { serve } from '@hono/node-server'
import { criarServidor } from './servidor.ts'

const { STEAM_CHAVE = '', SEGREDO = '', ENDERECO_PUBLICO, RENDER_EXTERNAL_URL, PORT = '3000' } = process.env

const app = criarServidor({
  chaveSteam: STEAM_CHAVE,
  segredo: SEGREDO,
  enderecoPublico: ENDERECO_PUBLICO || RENDER_EXTERNAL_URL || `http://localhost:${PORT}`
})
const servidor = serve({ fetch: app.fetch, port: Number(PORT) }, ({ port }) => {
  console.log(`Servidor do Kimera na porta ${port}`)
})

process.on('SIGTERM', () => servidor.close(() => process.exit(0)))
