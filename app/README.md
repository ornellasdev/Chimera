# Kymera Launcher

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

Os jogos ficam em `biblioteca.json`, na pasta de dados do aplicativo. As horas contam enquanto o processo aberto pelo Kymera está em execução e são gravadas a cada minuto. Se o arquivo escolhido só abre outro programa e fecha, ou se o Kymera for fechado antes do jogo, o restante da partida não é contado.

Na primeira abertura, a biblioteca salva pelo aplicativo quando ele se chamava Kimera (versões 0.4.0 e 0.5.0) ou Chimera (até a 0.3.0) é copiada para a pasta nova. A antiga não é apagada.

No Linux, arquivos `.exe` são abertos com o Wine, que precisa estar instalado.

## Importar jogos

"Importar jogos" traz de uma vez os jogos instalados da Steam e, no Windows, também os da Epic e da GOG. As listas são lidas de novo quando o aplicativo abre e quando a janela volta a ter foco. Ocultar um jogo não o desinstala, e importar outra vez mostra os ocultos.

### Epic e GOG

- **Epic:** a lista vem dos manifestos em `%PROGRAMDATA%\Epic\EpicGamesLauncher\Data\Manifests`. Para abrir um jogo, o Kymera chama a Epic e acompanha os programas da pasta do jogo com o PowerShell, por até 10 minutos até ele abrir e depois até ele fechar.
- **GOG:** a lista vem do registro do Windows. Os jogos abrem direto, sem o GOG Galaxy, e as horas contam enquanto o programa do jogo estiver aberto.

As horas dessas lojas são só as contadas pelo Kymera. Conquistas, capas e jogos da conta que não estão instalados ficam de fora. No Linux, adicione o jogo pelo arquivo. Para testes, `KYMERA_PASTA_EPIC` e `KYMERA_REGISTRO_GOG` trocam a pasta dos manifestos e o registro por uma cópia em `.reg`.

## Steam

A importação mostra os jogos da Steam já instalados, com as horas, as datas e as capas que a própria Steam guarda neste computador. Sem login, nada é enviado pela internet. Para abrir um jogo, o Kymera chama a Steam, que também conta as horas.

Sem login, as horas são da última conta que entrou na Steam neste computador. Para usar outra pasta da Steam, defina a variável `KYMERA_PASTA_STEAM`.

### Login

"Entrar com a Steam", no perfil, acrescenta os jogos da conta que não estão instalados. Ele passa pelo [servidor do Kymera](../servidor/README.md), que fica em `SERVIDOR`, em `src/main/jogos-ipc.ts`. A variável `KYMERA_SERVIDOR` troca o endereço ou, vazia, esconde o login. A sessão fica em `conta.json`, cifrada com o cofre de senhas do sistema; se o sistema não tiver um, só as permissões do arquivo a protegem. O perfil mostra as conquistas da Steam dos jogos com horas. Elas chegam aos poucos, 20 jogos por pedido, e só são consultadas de novo quando o jogo ganha horas. Com a conta ligada, o aplicativo também baixa da Steam o avatar e as capas que faltam.

Se os detalhes de jogos da conta forem privados na Steam, só os jogos instalados aparecem. Conquistas ainda não são importadas.
