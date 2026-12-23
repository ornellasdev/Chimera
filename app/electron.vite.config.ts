import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

// As licenças do que vai dentro do código acompanham o aplicativo.
const build = { license: { fileName: 'licencas.md' } }

export default defineConfig({
  main: { build },
  preload: {},
  renderer: {
    root: resolve('src/renderer'),
    build: { ...build, minify: true, rollupOptions: { input: resolve('src/renderer/index.html') } },
    plugins: [react()]
  }
})
