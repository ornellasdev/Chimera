import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'br.com.ornsoft.kymera',
  appName: 'Kymera',
  webDir: 'saida',
  android: { path: 'nativo', backgroundColor: '#000000' },
  plugins: {
    // A interface ocupa a tela toda e recebe em CSS o espaço das barras e do furo da câmera.
    SystemBars: { insetsHandling: 'css', style: 'DARK' }
  }
}

export default config
