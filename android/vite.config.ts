import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: { '@app': resolve(import.meta.dirname, '../app/src') },
    // O código de `app/` usa os pacotes desta pasta, para não haver dois Reacts.
    dedupe: ['react', 'react-dom', 'lucide-react', 'simple-icons']
  },
  build: {
    outDir: 'saida',
    // O WebView do Android 8 se atualiza pela Play Store, então não precisa de código antigo.
    target: 'chrome120',
    license: { fileName: 'licencas.md' }
  },
  test: { include: ['testes/*.test.ts'] }
})
