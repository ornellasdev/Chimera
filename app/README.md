# Aplicativo Kimera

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

## Biblioteca

Os jogos ficam em `biblioteca.json`, na pasta de dados do aplicativo. As horas contam enquanto o processo aberto pelo Kimera está em execução e são gravadas a cada minuto. Se o arquivo escolhido só abre outro programa e fecha, ou se o Kimera for fechado antes do jogo, o restante da partida não é contado.

Na primeira abertura, a biblioteca salva pelo aplicativo quando ele se chamava Chimera (até a versão 0.3.0) é copiada para a pasta nova. A antiga não é apagada.

No Linux, arquivos `.exe` são abertos com o Wine, que precisa estar instalado.

## Steam

"Importar da Steam" mostra os jogos já instalados, com as horas, as datas e as capas que a própria Steam guarda neste computador. Sem login, nada é enviado pela internet. A lista é lida de novo quando o aplicativo abre e quando a janela volta a ter foco. Para abrir um jogo, o Kimera chama a Steam, que também conta as horas.

Sem login, as horas são da última conta que entrou na Steam neste computador. Para usar outra pasta da Steam, defina a variável `KIMERA_PASTA_STEAM`.

### Login

"Entrar com a Steam", no perfil, acrescenta os jogos da conta que não estão instalados. Ele passa pelo [servidor do Kimera](../servidor/README.md), e só aparece quando há um endereço configurado em `SERVIDOR` ou na variável `KIMERA_SERVIDOR`. A sessão fica em `conta.json`, cifrada com o cofre de senhas do sistema; se o sistema não tiver um, só as permissões do arquivo a protegem. Com a conta ligada, o aplicativo também baixa da Steam o avatar e as capas que faltam.

Se os detalhes de jogos da conta forem privados na Steam, só os jogos instalados aparecem. Conquistas ainda não são importadas.
