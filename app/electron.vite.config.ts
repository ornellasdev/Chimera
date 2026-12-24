import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

// As licenças do que vai dentro do código acompanham o aplicativo.
const build = { license: { fileName: 'licencas.md' } }

export default defineConfig({
  main: {
    build: {
      ...build,
      // Os torrents rodam em outro processo, com o próprio arquivo.
      rollupOptions: { input: { index: resolve('src/main/index.ts'), torrents: resolve('src/main/downloads/processo.ts') } }
    },
    resolve: {
      alias: [
        // O WebRTC só serve para trocar com navegadores, e o uTP e o NAT pedem programas nativos.
        { find: /^(@thaunknown\/simple-peer\/lite\.js|utp-native|@silentbot1\/nat-api)$/, replacement: resolve('src/main/downloads/sem-uso.ts') }
      ]
    }
  },
  preload: {},
  renderer: {
    root: resolve('src/renderer'),
    build: { ...build, minify: true, rollupOptions: { input: resolve('src/renderer/index.html') } },
    plugins: [react()]
  }
})
