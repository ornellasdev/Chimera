# Kymera Launcher

Launcher em Electron, React e TypeScript para Windows e Linux. Requer Node.js 22.

```sh
npm install
npm run dev             # abre em modo de desenvolvimento
npm run tipos           # confere os tipos
npm run teste           # testes de unidade
npm run teste:app       # abre o aplicativo e confere as telas
npm run teste:atualizar # testa a atualização com o pacote do Linux já gerado
npm run pacote:linux    # gera o AppImage e o pacote do Arch em dist/
npm run pacote:windows  # gera o instalador e o pacote da loja; rode no Windows
```

- `src/main`: janela e acesso ao sistema.
- `src/preload`: a única ponte entre a interface e o sistema.
- `src/renderer`: a interface, sem acesso direto ao Node.js.
- `src/compartilhado`: tipos usados pelos dois lados.

## Biblioteca

Cada conta tem a própria biblioteca, em `biblioteca-<id da conta>.json`, na pasta de dados do aplicativo. Ela não é apagada quando a pessoa sai. O `biblioteca.json` das versões até a 0.19.0, que não tinha dono, passa para a primeira conta que entrar. Sem ninguém na conta, só a tela de login aparece. Sem um servidor configurado, o aplicativo abre sem login e usa o `biblioteca.json`. As horas contam enquanto o processo aberto pelo Kymera está em execução e são gravadas a cada minuto. No Windows, se o arquivo escolhido só abre outro programa da mesma pasta e fecha, o Kymera acompanha esse programa, e o save é guardado quando ele fecha. No Linux, ou se o outro programa estiver em outra pasta, o restante da partida não é contado. Com o Kymera fechado, nada é contado.

Na primeira abertura, a biblioteca salva pelo aplicativo quando ele se chamava Kimera (versões 0.4.0 e 0.5.0) ou Chimera (até a 0.3.0) é copiada para a pasta nova. A antiga não é apagada.

Clicar na capa abre a página do jogo, onde ficam renomear, remover e ocultar. Os favoritos valem para jogos de qualquer origem e ficam no mesmo arquivo.

O nível do perfil é calculado no aplicativo: 100 XP por conquista e 50 por hora jogada. A platina dá um bônus de 100 XP por conquista do jogo: com 32 conquistas, são 3.200. O nível 1 pede 100 XP, e cada nível pede 8 a mais que o anterior (`src/renderer/src/nivel.ts`). A cor e a borda mudam a cada 10 níveis, até o 1000: a dezena dá a forma, e a centena, o enfeite e o degradê (`FAIXAS`, no mesmo arquivo).

## Progresso e conquistas do Kymera

Os jogos de fora da Steam (adicionados, Epic, GOG e Battle.net) têm 10 conquistas do próprio Kymera, iguais para todos: horas jogadas, dias diferentes e a volta depois de 30 dias. Elas contam só o tempo que o Kymera já mede. Um jogo adicionado à mão também conta quando a pessoa o abre por fora: pela Steam, ele é reconhecido pelo número que ela diz estar aberto, e por um atalho ou outro programa, pelo caminho do arquivo (`por-fora.ts`). Os da Epic, da GOG e do Battle.net são reconhecidos pela pasta em que estão instalados e, se um sistema antitrapaça esconder o caminho, pelo nome do programa. No Windows, a lista é pedida ao próprio sistema, sem abrir o jogo para leitura. O Kymera só compara a lista de programas abertos com a biblioteca, no próprio computador, a cada 10 segundos. Nada muda na Steam, e os jogos de emulador ficam de fora.

- `src/compartilhado/progresso.ts` tem as conquistas e as contas, que o celular também usa.
- `src/main/progresso.ts` guarda o progresso em `progresso-<id da conta>.json`. Remover um jogo não o apaga: ele volta se o jogo for adicionado de novo com o mesmo nome. As horas de antes contam, sem data e sem aviso.
- Com o Google Drive ligado na aba Saves, cada computador grava o próprio arquivo, `Progresso dos jogos.json`, na pasta "Saves do Kymera", e o Kymera soma os de todos. O celular lê os mesmos arquivos. Nada passa pelo servidor do Kymera.

### Conquistas pelo save

Fora da Steam, um jogo não avisa o Kymera quando a pessoa faz uma conquista. Em jogos que anotam isso no próprio save, o Kymera lê a anotação e libera a conquista da Steam correspondente, com aviso e XP. Ninguém marca nada à mão, e nada muda na Steam. Só o save do próprio jogo é lido, nunca arquivos criados por cópias não autorizadas.

- `src/main/conquistas-do-save.ts` tem um leitor por jogo, pelo número dele na Steam. Hoje só há o de Stardew Valley. Para incluir outro, o save precisa provar a conquista: na dúvida, ela fica de fora.
- `src/main/vigia-do-save.ts` olha a data dos arquivos a cada 2 segundos com um jogo aberto. O limite é o próprio jogo: a conquista só aparece depois de ele salvar.
- Na primeira leitura, o que já estava no save entra sem aviso e sem data. Uma conquista liberada fica, mesmo que o save seja apagado.
- Tudo fica no mesmo arquivo do progresso, que vai para o Google Drive da pessoa e chega ao celular.
- `testes/abrir-save.mjs` joga, salva e confere a conquista na tela.

## Página do jogo

A página tem as abas Visão geral, Análises, Onde comprar, Conquistas, Mídia e Mods. A busca também mostra jogos da loja da Steam que a pessoa não tem, e eles abrem a mesma página. As partes ficam em `src/renderer/src/componentes/jogo`, e o celular usa as mesmas. Sem uma conta ligada, nada é buscado na internet.

- **Steam** (`src/main/loja-steam.ts`): preço em reais, edições, descontos, gêneros, capturas, trailers, nota e análises em português. São consultas públicas, sem chave. As capturas que a Steam marca para adultos ficam de fora.
- **Jogos de fora da Steam** (`src/main/pagina.ts`): no computador, o número na Steam vem de `dados/lugares-dos-saves.json`, a mesma lista que diz onde fica o save, pelo nome ou pela pasta. O que ela não tiver, e tudo no celular, é procurado na loja pelo nome, em português e em inglês, porque a Steam traduz alguns: The Plucky Squire é "O Escudeiro Valente". Nessa busca, a página só aparece se houver um jogo, e um só, com o mesmo nome.
- **Conquistas da Steam nos jogos de fora dela:** a aba Conquistas mostra, abaixo das do Kymera, a lista que a Steam publica, consultada a cada abertura. As secretas aparecem só como número. Veja como elas são liberadas em [Conquistas pelo save](#conquistas-pelo-save).
- **Outras lojas de PC:** o menor preço em lojas oficiais vem do servidor, pelo GG.deals, se ele tiver a chave. Os termos pedem crédito com link em toda tela que mostre esse preço, e que o botão leve à página do GG.deals. Xbox e PlayStation não oferecem os preços a outros aplicativos, então o botão só procura o jogo na loja. O Kymera nunca mostra um preço estimado.
- **Alertas de preço:** ficam na conta. O preço da Steam é conferido ao abrir o Kymera e a cada 6 horas com ele aberto, e o aviso aparece no sino do computador e no início do celular.
- **Mods** (`src/main/mods`): a pessoa escolhe um .zip ou uma pasta, confere o que vai mudar e confirma. Os arquivos trocados ficam guardados em `mods`, na pasta de dados, e voltam quando o mod é desligado ou removido. Um arquivo que a loja atualizou depois fica como está. Nada é gravado fora da pasta do jogo, e dois mods ligados não podem trocar o mesmo arquivo. No celular, a aba só mostra os mods da Oficina da Steam.

## Idiomas

O Kymera fala português e inglês. O texto em português é a chave: `t('Olá, {nome}', { nome })` mostra a frase como está em português e procura a tradução em `src/compartilhado/ingles.ts` quando o idioma é inglês. Uma frase sem tradução não passa em `npm run tipos`, e `testes/textos.test.ts` acha o texto de tela que ficou fora do `t()`.

- Quando a mesma palavra pede duas traduções, o que vem depois de `|` diz qual é e não aparece na tela: `t('Sair|servidor')`.
- Os erros do processo principal, do servidor e do Android são escritos em português e traduzidos ao chegar na tela, por `src/compartilhado/mensagens-em-ingles.ts`.
- A escolha fica em `idioma.json`, e a janela abre de novo para trocar. Sem escolha, quem já usava o Kymera continua em português, e uma instalação nova segue o sistema.
- As novidades de cada versão são escritas duas vezes: `build/novidades.md` e `build/novidades.en.md`. O histórico em inglês começa na 0.40.0.

`testes/abrir-em-ingles.mjs` passa pelas telas em inglês e falha se achar um texto em português.

## Atualizações

O Kymera procura uma versão nova 5 segundos depois de abrir e a cada 15 minutos, e também quando a pessoa volta para a janela, com pelo menos 5 minutos entre uma procura e outra. Ele olha a página de [versões do GitHub](https://github.com/ornellasdev/KymeraLauncher/releases). A versão achada ao abrir aparece em uma janela com as novidades. A achada depois só mostra o botão "Atualizar" ao lado do sino, que baixa e instala com um clique. Com um jogo ou uma chamada abertos, ele baixa e espera a pessoa confirmar. O arquivo é conferido antes de instalar:

- **AppImage:** troca o próprio arquivo.
- **Pacote do Arch:** instala com o `pacman`, e o sistema pede a senha.
- **Instalador do Windows:** roda o instalador novo em silêncio.
- **Microsoft Store:** quem atualiza é a loja.

Para publicar uma versão, mude `version` em `package.json` e escreva as novidades em `build/novidades.md`, com o número da versão no título. As novidades que estavam ali passam para o começo de `build/historico.md`, que o aplicativo mostra em "Versões anteriores". Quando a mudança chega à `main`, o fluxo "Publicar versão" gera os pacotes e cria a versão no GitHub. As mesmas novidades aparecem no pop-up do aplicativo.

`KYMERA_ATUALIZACOES` troca o endereço das versões ou, vazia, desliga a procura.

## Linux

Há dois arquivos: o AppImage, para qualquer distribuição, e o `.pkg.tar.zst`, para Arch, CachyOS e derivados. O segundo instala o Kymera em `/opt`, com ícone no menu:

```sh
sudo pacman -U Kymera-Launcher-*-x86_64.pkg.tar.zst   # instala ou atualiza
sudo pacman -R kymera-launcher                        # remove
```

Gerar o pacote do Arch pede `bsdtar` e `zstd` (no Ubuntu, `libarchive-tools` e `zstd`).

Jogos de Windows (`.exe`) abrem assim:

- **Com o Proton-CachyOS**, se ele e o `umu-launcher` estiverem instalados. Os jogos dividem a pasta padrão do umu, `~/Games/umu/umu-default`, e por isso um espera o outro fechar. `PROTONPATH` escolhe outro Proton e `WINEPREFIX`, outra pasta.
- **Com o Wine**, nos outros casos. Se só o umu existir, ele baixa um Proton na primeira vez.
- Um jogo que está dentro da pasta de um Wine ou de um Proton (`…/drive_c/…`) abre com aquela mesma pasta, para manter os saves.

No CachyOS, os jogos abertos pelo Kymera passam pelo `game-performance`, que liga o perfil de desempenho e impede a suspensão até o jogo fechar. Quem abre os jogos da Steam é a própria Steam: para eles, ponha `game-performance %command%` nas opções de inicialização.

O que foi encontrado neste computador aparece em Configurações, em "Jogos no Linux".

## Adicionar jogos

O botão "Adicionar jogo" reúne as formas de pôr um jogo na biblioteca:

- **Jogo do PC:** a pessoa escolhe o arquivo ou uma pasta. `src/main/achados.ts` procura programas na pasta e deixa de lado instaladores e ferramentas que só acompanham o jogo. No Linux, um arquivo sem permissão de execução a recebe ao ser adicionado.
- **Abrir com outro programa:** fica dentro de "Jogo do PC". A biblioteca guarda o arquivo e o programa que o abre, que pode ser um emulador. `src/main/emuladores.ts` conhece os argumentos dos mais comuns; os outros programas recebem só o caminho do arquivo. O RetroArch também pede o núcleo.

A interface só consegue adicionar arquivos que passaram por uma janela do sistema ou pela busca do Kymera.

## Importar jogos

"Importar de outro launcher" traz de uma vez os jogos instalados da Steam e do Battle.net e, no Windows, também os da Epic e da GOG. As listas são lidas de novo quando o aplicativo abre e quando a janela volta a ter foco. Ocultar um jogo não o desinstala, e importar outra vez mostra os ocultos.

### Epic, GOG e Battle.net

- **Epic:** a lista vem dos manifestos em `%PROGRAMDATA%\Epic\EpicGamesLauncher\Data\Manifests`. Para abrir um jogo, o Kymera chama a Epic, e as horas contam quando ele aparece entre os programas abertos.
- **GOG:** a lista vem do registro do Windows. Os jogos abrem direto, sem o GOG Galaxy, e as horas contam enquanto o programa do jogo estiver aberto.
- **Battle.net:** a lista vem dos programas instalados no registro do Windows. No Linux, vem do registro de cada Windows simulado (Wine, Lutris, Bottles, Heroic, Faugus, umu e Proton da Steam) em que houver o Battle.net. No Windows, o Kymera pede ao Battle.net para abrir o jogo. No Linux, a pessoa abre pelo Battle.net, porque usar outro Wine poderia estragar a instalação. O Warzone aparece como "Call of Duty", o programa em que ele vem.

As horas dessas lojas são só as contadas pelo Kymera. As conquistas da própria loja, capas, descrições e jogos da conta que não estão instalados ficam de fora. No Linux, adicione os da Epic e da GOG pelo arquivo. Para testes, `KYMERA_PASTA_EPIC` troca a pasta dos manifestos, e `KYMERA_REGISTRO_GOG` e `KYMERA_REGISTRO_BATTLENET` trocam o registro por uma cópia em `.reg`.

## Steam

A importação mostra os jogos da Steam já instalados, com as horas, as datas e as capas que a própria Steam guarda neste computador. Sem login, nada é enviado pela internet. Para abrir um jogo, o Kymera chama a Steam, que também conta as horas.

Sem login, as horas são da última conta que entrou na Steam neste computador. Para usar outra pasta da Steam, defina a variável `KYMERA_PASTA_STEAM`.

### Login

O perfil oferece as formas de entrar que o servidor tiver configurado: Steam, Google, Epic Games e um código por e-mail. Antes de entrar, a pessoa passa pela [verificação humana](../servidor/README.md#verificação-humana): no navegador ou, no e-mail, em um quadro dentro do diálogo. Todas levam a uma conta do Kymera, e em Configurações dá para ligar várias à mesma conta. A Steam acrescenta os jogos da conta que não estão instalados. O login passa pelo [servidor do Kymera](../servidor/README.md), que fica em `SERVIDOR`, em `src/main/jogos-ipc.ts`. A variável `KYMERA_SERVIDOR` troca o endereço ou, vazia, esconde o login. A sessão fica em `conta.json`, cifrada com o cofre de senhas do sistema; se o sistema não tiver um, só as permissões do arquivo a protegem. O perfil mostra as conquistas da Steam dos jogos com horas. Elas chegam aos poucos, 20 jogos por pedido, e só são consultadas de novo quando o jogo ganha horas. A página de um jogo busca cada conquista dele, com nome, ícone e data. As conquistas feitas ficam em `conquistas.json`, com a raridade que a Steam publica, e são apagadas ao sair da conta. Com a conta ligada, o aplicativo também baixa da Steam o avatar, as capas e artes que faltam e, da loja, a descrição dos jogos.

Se os detalhes de jogos da conta forem privados na Steam, só os jogos instalados aparecem.

## RetroAchievements

`src/main/retro.ts` serve ao computador e ao celular. Ele lê a [API pública do site](https://github.com/RetroAchievements/api-docs) com a "Web API Key" da própria pessoa. Essa API só lê: quem confere e desbloqueia as conquistas é o emulador, com a conta ligada nele. A API que desbloqueia é reservada aos emuladores e aos jogos aprovados pelo site.

As conquistas ficam só no aparelho, em `retro-<conta>.json`, com a chave cifrada pelo cofre de senhas do sistema. A chave também vai para a conta do Kymera, cifrada pelo servidor, para valer nos outros aparelhos. Cada um compara a sua ligação com a da conta ao abrir, ao voltar ao Kymera e ao entrar em Conquistas, no máximo uma vez por minuto. Desligar em um desliga em todos e precisa do servidor.

Com a conta ligada, `src/main/emulador-aberto.ts` procura a cada 20 segundos um emulador entre os programas abertos. Enquanto houver um, o Kymera pergunta ao site, no máximo uma vez por minuto, qual é o jogo. O nome dele aparece para os amigos, com as mesmas escolhas de privacidade dos outros jogos.

Todas as conquistas do site contam no nível e aparecem no perfil, mesmo as de jogos que não estão na biblioteca. Um jogo de emulador da biblioteca não conta duas vezes. Na primeira leitura depois de abrir, o Kymera pede a lista inteira, em partes de 500, e depois só as novas. A raridade pede uma consulta por jogo, uma de cada vez, e fica guardada.

Um jogo de emulador da biblioteca é ligado ao do site pelo nome, sem contar acentos, pontuação e maiúsculas. Se o site tiver o mesmo nome em dois consoles, o Kymera não escolhe nenhum. Para testes, `KYMERA_RETRO` troca o endereço do site.

## Amigos

Com a conta ligada, o aplicativo avisa o servidor a cada minuto, ou a cada 3 minutos em segundo plano, e recebe a situação dos amigos na mesma resposta. Ele avisa na hora quando um jogo abre ou fecha. A pessoa fica ausente depois de 10 minutos sem usar o computador, se nenhum jogo estiver aberto. Quem fecha o Kymera aparece como offline, mesmo que o jogo continue.

Os jogos da Steam são percebidos no Linux pelo processo `reaper SteamLaunch` e no Windows pelo valor `RunningAppID` do registro. Um jogo oculto da biblioteca não aparece para os amigos. A escolha de esconder o jogo ou ficar invisível fica em `amigos.json`, só neste computador.

## Música do Spotify

Com a opção ligada em Configurações, na categoria "Atividade", `src/main/spotify.ts` olha a cada 10 segundos o que toca no aplicativo do Spotify: no Linux, pelo MPRIS, com o `busctl` do systemd; no Windows, pelos controles de mídia do sistema, com o PowerShell. O Spotify aberto no navegador não conta. No Windows não vem o número da faixa, então o link abre a busca, e um podcast pode aparecer como música.

A API do Spotify ficou de fora: sem uma aprovação, ela só atende [cinco pessoas por aplicativo](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security). A marca e o link seguem as [regras de marca do Spotify](https://developer.spotify.com/documentation/design), e a capa do álbum não aparece.

## Mini perfil

O mouse parado em uma foto ou em um nome abre um quadro com a situação, o jogo, a música e a descrição. No celular, é um toque. `Foto` e `NomeDaPessoa` já abrem o quadro sozinhos; para outro desenho, use `ComMiniPerfil`. O que aparece de cada pessoa é decidido em `src/renderer/src/miniPerfil.ts`, só com o que o aparelho já recebeu: música e descrição dos amigos, situação e jogo de quem está no servidor aberto. O overlay não tem o quadro.

## Conversas

`src/main/conversas.ts` serve ao computador e ao celular. Ele ouve o canal de avisos do servidor e busca a lista de conversas quando algo muda. As mensagens não ficam guardadas no computador. Com o Kymera em segundo plano, uma mensagem nova aparece como notificação do sistema.

`src/main/anexos.ts` guarda as imagens no servidor e busca os GIFs direto no KLIPY, com as [regras do servidor](../servidor/README.md#imagens-e-gifs). A interface prepara cada imagem em `src/renderer/src/imagens.ts`. Os botões só aparecem quando o servidor diz que aceita. O texto "Search KLIPY" do campo de busca é uma exigência do KLIPY.

## Saves

A aba Saves guarda os saves no Google Drive da própria pessoa, na pasta "Saves do Kymera". A permissão é a `drive.file`, então o Kymera só enxerga os arquivos que ele criou. Os arquivos vão direto do computador para o Google; o [servidor](../servidor/README.md#saves) só cuida da permissão.

O código fica em `src/main/saves`:

- `lugares.ts` diz onde cada jogo guarda os saves no Windows, no Linux e dentro do Proton ou do Wine. A lista, `dados/lugares-dos-saves.json`, vem do [Ludusavi Manifest](https://github.com/mtkennerly/ludusavi-manifest) (MIT), feito com os dados da [PCGamingWiki](https://www.pcgamingwiki.com). `scripts/lugares-dos-saves.py` a atualiza. Para um jogo fora dela, a pessoa escolhe a pasta; se ela já tiver jogado, o Kymera avisa. O nome das pastas só conta até a da pessoa ou uma em que ela junta jogos.
- `arquivos.ts` lê, empacota e troca os arquivos.
- `copias.ts` compara o save daqui com os da nuvem, e `drive.ts` fala com o Google. Os dois servem também ao celular.
- `aprender.ts` descobre onde um jogo adicionado à mão gravou. Quando ele fecha e o save não está no lugar conhecido, o Kymera compara as datas dos arquivos nas pastas comuns de save e na do jogo com a hora em que ele abriu, sem abrir nenhum arquivo. Com uma pasta só que tenha o nome do jogo e cara de save, ele passa a usá-la; na dúvida, pergunta uma vez na tela Saves.
- `saves.ts` junta tudo: guarda quando um jogo fecha, e ao abrir o Kymera termina o que ficou pendente.

Nenhum save é trocado sem uma cópia:

- Cada backup é um `.zip` novo, que nunca é alterado. Ficam as 20 cópias automáticas mais novas de cada jogo, além das feitas à mão e das que ainda valem. As outras vão para a lixeira do Drive.
- Antes de restaurar, o save do computador vai para a nuvem. Se ele não puder ir, nada é trocado. O save anterior também fica em `saves-anteriores`, na pasta de dados do Kymera, até a próxima restauração do mesmo jogo.
- Cada cópia diz até que hora conhecia a nuvem. Se o jogo andou em dois computadores, as duas cópias ficam como atuais e a pessoa escolhe.
- O backup é conferido por inteiro antes de o primeiro arquivo ser gravado, e só entra nos lugares que o próprio jogo usa. Se a troca falhar no meio, o save anterior volta.

Ficam de fora os saves no registro do Windows, as pastas com mais de 200 MB ou 5 mil arquivos e a troca entre a versão de Linux e a de Windows do mesmo jogo, quando elas usam pastas diferentes. Para testes, `KYMERA_DRIVE` troca o endereço do Google Drive.

## Servidores e chamadas

`src/main/servidores.ts` e `src/main/voz.ts` falam com o servidor e servem ao computador e ao celular. A chamada em si é WebRTC e fica na interface, em `src/renderer/src/voz`: `chamada.ts` cuida da sala, e `ligacao.ts`, da conexão com cada pessoa dela. A chamada continua ao trocar de tela e volta sozinha depois de uma queda de internet.

A câmera e a tela têm caminhos próprios na conexão, então vão ao mesmo tempo. As versões até a 0.28.0 não conhecem o da câmera: com elas, a voz e a tela funcionam, e a câmera não aparece. `src/renderer/src/voz/aparelhos.ts` guarda o microfone, a saída de som e a câmera escolhidos em cada aparelho. No Android, o navegador interno só deixa escolher o microfone, e o som sai pelo mesmo lugar.

O toque de quem recebe uma ligação é `Sons/OGG/toque.ogg`, com volume próprio nas Configurações. Os sons da chamada ficam em `Sons/OGG/chamada`, e `avisos.ts` escolhe qual tocar a cada mudança. Quem sai também derruba a conexão, então o som de queda espera um pouco para saber se foi isso. Os efeitos sonoros (`efeitos.ts`, `Sons/OGG/efeitos`) vão de um aparelho para o outro só pelo nome, no mesmo canal que combina as imagens: cada Kymera toca o próprio arquivo, e uma versão que não conhece o nome não toca nada.

A sala tem três modos, em `vistas.ts`: a Sala mostra as pessoas, o Destaque, uma transmissão grande, e o Multiview, todas. Só chega o que está na tela, e no Multiview as transmissões pequenas vêm com menos pontos. Só uma toca o som por vez, até a pessoa ligar o de outra. O volume da voz e da transmissão de cada pessoa fica guardado no aparelho.

A tela é transmitida em uma das qualidades de `LIBERADAS`, em `qualidade.ts`. Hoje só há 720p a 60 FPS, para segurar o custo. A tela mostra a qualidade escolhida, e não a de cada instante. Quem assiste pode pedir menos, e vale o menor dos dois. O pedido vai pela própria conexão, e as versões até a 0.22.0 o ignoram. Cada pessoa recebe uma cópia da imagem, e todas juntas usam até 12 Mbps. `qualidade.ts` faz essas contas. Com outra opção liberada, quem transmite precisa passar a contar a sua a quem assiste, para o selo dos dois lados ser o mesmo.

Os links `kymera://convite/CÓDIGO` abrem o Kymera na confirmação de um convite. No Windows, o próprio aplicativo os registra, e no Linux, o pacote instalado.

Ao transmitir a tela, o som do computador vai junto, sem as vozes da chamada:

- **Windows:** o Electron captura o som e deixa o próprio Kymera de fora.
- **Linux:** `src/main/som-da-tela.ts` cria uma saída no PipeWire, liga nela o som dos outros programas e a usa como microfone. Precisa de `pactl`, `pw-dump` e `pw-link`. Sem eles, só a imagem é transmitida. No Wayland, o sistema pergunta qual tela ou janela transmitir.

`node testes/abrir-chamada.mjs` faz uma chamada no aplicativo, com o aparelho de outra pessoa em uma janela escondida. Com `KYMERA_SOM_DE_VERDADE=1` e um programa tocando um tom de 440 Hz, confere também o som da tela no Linux.

## Overlay

O overlay é feito de duas janelas transparentes, sempre no alto. Elas não entram no processo do jogo, para não ser confundidas com trapaça. A janela `fixo` mostra o que está fixado e deixa os cliques passarem para o jogo. A janela `painel` abre com o atalho, `Ctrl+Shift+O` de início, e recebe o mouse e o teclado. As duas só existem enquanto um jogo está aberto ou com "Experimentar agora".

- `src/main/overlay/overlay.ts` guarda os ajustes, em `overlay.json`, e decide quando as janelas existem. `avisar` mostra um cartão por cima do jogo.
- `src/main/overlay/janelas.ts` cria as janelas e registra o atalho.
- `src/main/overlay/processo.ts` cuida do Wayland, que não deixa um programa ficar por cima dos outros. Lá, as janelas ficam em um segundo processo do Kymera, que usa o XWayland.
- `src/main/overlay/desempenho.ts` mede o processador e a placa de vídeo, com o `nvidia-smi` ou os arquivos da AMD no Linux. O que não dá para medir não aparece.
- `src/renderer/src/overlay` tem as páginas. `ContarAoOverlay.tsx` conta a elas o que acontece no Kymera, e `espelho.ts` passa o vídeo da transmissão por uma conexão WebRTC dentro do computador.

Limites:

- **FPS:** só dá para contar por dentro do jogo. No Linux, a pessoa pode ligar o MangoHud, que vem desligado por causa dos programas anti-trapaça. O jogo abre com ele, sem mostrar nada, e `src/main/overlay/mangohud.ts` lê as medições que ele grava em `fps/medicoes`, na pasta de dados do Kymera. Um jogo da Steam só abre com ele se a pessoa colar o texto dos ajustes nas opções de inicialização. No Windows, os FPS não aparecem.
- **Windows:** um jogo em tela cheia exclusiva cobre o overlay. Em janela sem bordas, funciona.
- **Wayland:** o atalho chega ao Kymera quando o jogo usa o XWayland, como quase todos os do Proton. Para um jogo que usa o Wayland direto, crie nas configurações do sistema um atalho para `kymera --overlay`, que abre e fecha o painel.
