# Kymera para Android

Versão do Kymera para celular, ajustada para os Samsung Galaxy. Mostra o início, a biblioteca da Steam, as conquistas, os amigos e o perfil. Os jogos do computador continuam nele: aqui, "Abrir na Steam" abre a página do jogo. O celular só abre os jogos instalados pela Play Store.

As telas são em React e reaproveitam componentes e regras de [`app/`](../app/README.md) pelo atalho `@app`. O [Capacitor](https://capacitorjs.com) coloca essas telas em um aplicativo Android.

## Ajustes para os Galaxy

- **Tela AMOLED:** fundo preto puro, que apaga os pontos da tela. Dá para desligar em Configurações, em "Aparência".
- **Uma mão:** título grande no alto e navegação embaixo, como na One UI.
- **Fold, tablets, DeX e celular deitado:** a navegação vai para o lado, e a lista usa mais colunas. Abrir ou fechar o aparelho não reinicia o aplicativo.
- **Tela de fora do Flip:** as telas cabem em 480 px de altura ou menos.
- **120 Hz:** só o que aparece na lista é desenhado, e não há desfoque.
- **Bateria:** nada roda com o aplicativo fechado, a não ser que a pessoa ligue "Mostrar o jogo aberto no celular" ou "Mostrar a música do Spotify". O jogo não é olhado com a tela apagada, e a música só acorda o Kymera quando muda.
- **Acessibilidade:** botões de 48 px ou mais, e as telas aceitam a letra grande do sistema.
- **Ícone:** acompanha as cores do tema.

## Organização

- `src/telas` e `src/*.tsx`: o que aparece na tela.
- `src/motor`: login, sessão, pedidos ao servidor e dados guardados. Faz o papel do processo principal do computador e tem o mesmo contrato (`window.kymera`).
- `nativo/`: projeto Android. `CelularPlugin.java` cifra a sessão com uma chave do Android Keystore.

O login volta por `br.com.ornsoft.kymera:/entrar`, porque o Android congela o aplicativo enquanto a pessoa está no navegador. O código que volta só vale com o verificador, que não sai do celular. O celular lê os amigos por `GET /eu/amigos`, que não muda a situação nem o jogo mostrado pelo computador.

## Página do jogo

As abas são as do computador, com o visual de `src/jogo.css`. A aba Mods só mostra os da Oficina da Steam, porque no celular não há a pasta do jogo. O alerta de preço aparece no Início.

## RetroAchievements

Fica em Conquistas, no Perfil, com o mesmo código do computador. A chave e as conquistas ficam só no celular, no banco `retro-<conta>` do aplicativo. O celular não reconhece o emulador aberto, então só mostra o que o site já registrou. As conquistas do site contam no nível e aparecem no perfil, como no computador.

## Conversas

As mensagens chegam na hora com o aplicativo aberto. Em segundo plano, ele se desliga do canal de avisos para poupar bateria, e busca o que chegou quando a pessoa volta.

Com o aplicativo fechado, quem avisa é o Firebase Cloud Messaging. O servidor só acorda o celular e diz se foi uma mensagem ou uma ligação, sem dizer de quem. `AvisosService.java` busca as conversas no servidor do Kymera, com a sessão, e `Avisos.java` mostra a notificação. O registro acontece depois do login, com os dados públicos que vêm de `GET /eu/canal`, então não há `google-services.json` no projeto. Celulares sem os serviços do Google só recebem com o Kymera aberto.

## Partidas

O lembrete de uma partida toca 10 minutos antes, mesmo com o Kymera fechado. `Lembretes.java` marca um alarme no Android para cada partida a que a pessoa vai, e `LembreteReceiver.java` confere no servidor se ela ainda existe antes de avisar. O alarme não é exato, para não pedir mais uma permissão, e pode atrasar alguns minutos.

## Saves

"Saves na nuvem", no Perfil, mostra e apaga os backups que os computadores guardaram no Google Drive da pessoa. Guardar e restaurar só acontecem no computador, porque o Android não deixa um aplicativo mexer nos arquivos dos jogos. O Google Drive é ligado pelo navegador, com a mesma volta do login.

## Chamadas

A chamada é a mesma do computador, dentro das telas do Kymera. O que é do Android fica na parte nativa:

- `ChamadaService.java` segura a chamada com outro aplicativo na frente e mostra a notificação com o botão de sair.
- `TelaCapturada.java` captura a tela em H.264, porque o navegador interno do Android não faz isso. `src/tela.ts` recebe as imagens e as transmite. O som dos jogos do celular não vai junto. A transmissão começa em 720p a 30 quadros por segundo e, durante ela, a pessoa escolhe até 1080p a 60, o que vale também para as próximas. Se o celular não comprimir essa qualidade, a captura volta para 720p a 30.
- `TelaCheia.java` deixa uma transmissão ocupar a tela toda, e `CelularPlugin.abrirJanelinha` encolhe o Kymera para uma janela por cima dos outros aplicativos, só com a transmissão.
- `Avisos.java` toca quando um amigo liga com o Kymera fechado, com os botões de atender e recusar. Também mostra as mensagens e os pedidos de amizade.

## Jogo aberto no celular

A opção começa desligada e pede o "Acesso ao uso" do Android. `JogoService.java` olha a cada 20 segundos qual aplicativo está na frente e só informa o nome dos jogos instalados pela Play Store. O nome vai para `POST /eu/celular` quando muda e a cada 3 minutos.

## Música do Spotify

A opção começa desligada. `MusicaService.java` ouve os [avisos que o Spotify manda a outros aplicativos](https://developer.spotify.com/documentation/android/tutorials/android-media-notifications), que só existem se a pessoa ligar "Device Broadcast Status" dentro dele. Não pede nenhuma permissão nova: ler as notificações também funcionaria, mas daria ao Kymera acesso às de todos os aplicativos. Cada música vai para `POST /eu/musica` com o tempo que falta, e o servidor a esquece quando ela acaba.

## Idiomas

As telas usam os mesmos textos e as mesmas traduções do computador (veja "Idiomas" em `app/README.md`). O que o Android mostra sozinho, como avisos e atalhos, fica em `res/values/strings.xml` e `res/values-en/strings.xml`, e o código Java lê esses textos por `Idioma.texto(...)`, que segue a escolha feita no Kymera, e não a do sistema.

## Desenvolver

Precisa de Node 24, Java 21 e o Android SDK 37.

```sh
npm ci
npm run tipos
npm run teste
npm run teste:telas   # precisa de KYMERA_NAVEGADOR com o caminho do Chrome
npm run apk           # nativo/app/build/outputs/apk/debug
```

## Versões

O celular e o computador têm a mesma versão, a de `app/package.json`, e saem na mesma Release do GitHub. O fluxo "Publicar versão" gera o APK assinado e o anexa. O aplicativo procura a versão nova ali, mostra as novidades, baixa o APK e o entrega ao Android, que pede a confirmação da pessoa.

A assinatura usa os segredos `KYMERA_KEY_BASE64` (o arquivo da chave em base64) e `KYMERA_KEY_SENHA` do repositório. A chave nunca entra no código, e toda versão precisa da mesma: o Android recusa a atualização assinada por outra. Fora do GitHub, `./gradlew assembleRelease` em `nativo/` assina quando `KYMERA_CHAVE` tem o caminho da chave e `KYMERA_CHAVE_SENHA` tem a senha.
