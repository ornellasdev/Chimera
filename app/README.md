# Aplicativo Chimera

Launcher em Electron, React e TypeScript para Windows e Linux. Requer Node.js 22.

```sh
npm install
npm run dev            # abre em modo de desenvolvimento
npm run tipos          # confere os tipos
npm run teste          # testes de unidade
npm run teste:app      # abre o aplicativo e confere as telas
npm run pacote:linux   # gera o AppImage em dist/
npm run pacote:windows # gera o instalador e o pacote da loja; rode no Windows
```

- `src/main`: janela e acesso ao sistema.
- `src/preload`: a única ponte entre a interface e o sistema.
- `src/renderer`: a interface, sem acesso direto ao Node.js.
- `src/compartilhado`: tipos usados pelos dois lados.
