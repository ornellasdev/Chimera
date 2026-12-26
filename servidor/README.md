# Servidor do Kymera Launcher

Faz o login com a Steam, entrega o perfil, a biblioteca completa e as conquistas da conta ao aplicativo e cuida dos amigos. É uma [Edge Function](https://supabase.com/docs/guides/functions) do Supabase, em TypeScript, no projeto Kymera. O aplicativo chega a ela por `https://kymera.ornsoft.com.br/api`, que o [`site/`](../site/README.md) repassa ao Supabase.

O código fica em `supabase/functions/kymera`. Os testes rodam no Node.js 22.18 ou mais novo e no Deno, que o Supabase usa:

```sh
npm install
npm run tipos
npm run teste
npm run teste:deno
```

## Chaves

Este código é público. As chaves ficam só no Supabase.

| Variável | Para quê |
|---|---|
| `STEAM_KEY` | Consultar a Steam. Os [termos](https://steamcommunity.com/dev/apiterms) proíbem compartilhá-la. |
| `SUPABASE_SECRET_KEYS` | Assinar os logins e chegar ao banco. O Supabase cria e preenche sozinho; trocar a chave `default` desconecta todo mundo. |
| `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` | Opcionais. Ligam o login com o Google. |
| `EPIC_CLIENT_ID` e `EPIC_CLIENT_SECRET` | Opcionais. Ligam o login com a Epic Games. `EPIC_DEPLOYMENT_ID` só é preciso se a Epic pedir. |
| `GGDEALS_KEY` | Opcional. Mostra o menor preço nas lojas oficiais de PC, pelo [GG.deals](https://gg.deals/api/). A chave grátis fica nas [configurações da conta](https://gg.deals/settings/) e só vale para uso não comercial. Sem ela, a página do jogo mostra só o preço da Steam. |
| `KLIPY_KEY` | Opcional. Liga os [GIFs](#imagens-e-gifs), com uma chave grátis do [KLIPY](https://partner.klipy.com). Sem ela, o botão de GIF não aparece. |
| `RESEND_KEY` | Opcional. Liga o login por e-mail, enviado pelo [Resend](https://resend.com). |
| `TURNSTILE_SECRET` | Opcional. Liga a [verificação humana](#verificação-humana) no login. |
| `EMAIL_REMETENTE` | Opcional. Vazio, vale `Kymera <entrar@kymera.ornsoft.com.br>`. |
| `TURN_ENDERECO`, `TURN_USERNAME` e `TURN_PASSWORD` | Os três juntos ocultam o IP nas [chamadas](#chamadas). Sem eles, só entra em uma chamada quem desligar essa opção. |
| `ENDERECO_PUBLICO` | Opcional. Troca o endereço público do servidor, sem barra no fim. Vazio, vale `https://kymera.ornsoft.com.br/api`. |

Para configurar a chave da Steam:

1. Crie a chave em <https://steamcommunity.com/dev/apikey>, com o domínio `kymera.ornsoft.com.br`.
2. Salve em [Edge Functions > Secrets](https://supabase.com/dashboard/project/olozgyqhgdthybrihfnj/functions/secrets), com o nome `STEAM_KEY`.
3. Abra [`/saude`](https://kymera.ornsoft.com.br/api/saude). A resposta tem `"ok":true` com a chave salva e `"ok":false` sem ela.

Uma forma de entrar só aparece no aplicativo quando as chaves dela estão salvas. No Google e na Epic, o endereço de retorno é `https://kymera.ornsoft.com.br/api/entrar/volta`:

- **Google:** crie um cliente OAuth do tipo "Aplicativo da Web" em <https://console.cloud.google.com/auth/clients>. Para entrar, o Kymera pede só `openid` e `profile`. Para os [saves](#saves), ative a [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com) e adicione o escopo `drive.file` em "Acesso a dados". Enquanto o aplicativo estiver em modo de teste, só entram os e-mails cadastrados, e a permissão do Drive vence em 7 dias.
- **Epic Games:** crie um aplicativo em <https://dev.epicgames.com/portal>, com a permissão `basic_profile`. Até a Epic aprovar a marca, só entra quem é da organização que criou o aplicativo.
- **E-mail:** cadastre o domínio `kymera.ornsoft.com.br` em <https://resend.com/domains>. O plano grátis envia 100 e-mails por dia, e o servidor para em 95.
- **GOG:** não oferece login para aplicativos de fora. O [OpenID dela](https://docs.gog.com/sdk-openid/) é só para jogos publicados na loja.

## Login

1. O aplicativo sorteia um verificador e abre `/entrar?provedor=…` no navegador com o hash dele.
2. A pessoa entra no site do provedor, que nunca mostra a senha ao Kymera.
3. O servidor confirma a resposta com o provedor e devolve ao aplicativo um código que vale 5 minutos.
4. O aplicativo troca o código e o verificador por uma sessão de 90 dias em `/sessao`.

No passo 3, o navegador entrega o código em `127.0.0.1`, que é o próprio computador da pessoa. O aplicativo só escuta ali durante o login, e ninguém precisa configurar nada.

No Android, o navegador entrega o código em `br.com.ornsoft.kymera:/entrar`, que abre o aplicativo do celular. O sistema congela o aplicativo durante o login, então ele não conseguiria escutar em `127.0.0.1`.

Por e-mail, não há navegador nem senha: `/email` envia 6 números, e `/email/conferir` os troca pelo mesmo código do passo 3. Os números valem por 10 minutos e 5 tentativas, e o banco guarda só um resumo assinado deles. O limite do dia é de todos: quem pedir códigos para muitos endereços pode deixar o login por e-mail parado até o dia seguinte, mas os outros continuam.

### Verificação humana

Antes de cada login, o [Turnstile](https://developers.cloudflare.com/turnstile/) do Cloudflare confere se há uma pessoa. Quase sempre ele não pede nada. O aplicativo não consegue mostrá-lo sozinho, porque ele só funciona em uma página da internet, então a página `/verificar` do [`site/`](../site/README.md) o mostra:

- **Steam, Google e Epic:** `/entrar` manda o navegador para `/verificar`, que volta com o token no mesmo pedido. Só então a pessoa vai para o provedor. As versões antigas do aplicativo também passam por ela.
- **E-mail:** `/entrar/opcoes` diz em `humano` o endereço da página, e o aplicativo a mostra dentro do diálogo do e-mail. `/email` só envia o código com o token. As versões até a 0.34 não o mandam e recebem um aviso para atualizar.

O servidor confere cada token com o Cloudflare: ele vale uma vez, por 5 minutos, só para este domínio e só para o login em que foi feito. Sem resposta do Cloudflare, ninguém entra. Quem já tem uma sessão continua nela.

Tudo isso só liga com `TURNSTILE_SECRET` salvo, e apagá-lo desliga. A chave secreta fica no [painel do Turnstile](https://dash.cloudflare.com/?to=/:account/turnstile), em "Kymera login". A pública está em `site/publico/verificar.js`. Antes de salvar a secreta, publique o site e a versão do aplicativo que mostra a página. Em `/saude`, `"humano":true` diz que a verificação está ligada.

As respostas da Steam ficam na memória por até 5 minutos. Como a sessão é só um texto assinado, sair apaga a sessão do computador, mas não a invalida no servidor antes do prazo.

## Contas

A conta do Kymera é uma linha em `pessoas`, e cada forma de entrar é uma linha em `logins`. O primeiro login cria a conta, e `POST /eu/logins` liga outro a ela, com no máximo um de cada tipo. As contas nunca são ligadas sozinhas, nem quando o e-mail é o mesmo.

Se o login já for de outra conta, o servidor recusa e o aplicativo pergunta se deve juntar as duas. Só dá para juntar quem provou que entra nas duas, e só se elas não tiverem logins do mesmo tipo. Os amigos e os logins vêm para a conta aberta, e a outra é apagada.

As sessões das versões até a 0.15.0 só dizem o SteamID. Elas continuam valendo e levam à conta que tem essa Steam.

## Perfil

`PUT /eu/perfil` muda nome, descrição (até 190 letras), jogo da capa e foto, e só o que vier no pedido. A foto é um JPEG de até 80 KB, que os aplicativos recortam e reduzem para 320 por 320 pixels antes de enviar. Ela fica no próprio banco, uma por conta, e `/foto/<id>` a entrega a quem tiver o endereço, que não dá para adivinhar e muda a cada foto. Os aparelhos a guardam por até um dia. Quem não enviou uma foto usa a da Steam.

## Administração

Uma conta só administra a plataforma. Ela tem o maior plano, sem prazo, e as rotas de `/eu/admin`: dar, trocar e tirar assinaturas e selos de verificação, suspender, reativar e apagar contas, e, em qualquer servidor, trocar o dono, remover pessoas e apagar. O papel é lido no banco a cada pedido, e um teste confere que todas essas rotas recusam as outras contas. Nenhuma delas mostra e-mails, SteamID ou quem está online, e as mensagens só aparecem quando alguém as denuncia, uma a uma.

Nenhuma rota nem função do banco dá esse papel. Quem tem acesso ao projeto do Supabase o dá pelo editor de SQL, com o número da conta:

```sql
update public.pessoas set administra = true where id = '…';
```

- **Assinaturas:** uma linha em `assinaturas` por pessoa, com `lite`, `plus` ou `pro`. Vencida, ela deixa de valer sozinha. `/eu/perfil` diz o plano. Ainda não há cobrança, e nenhum recurso depende dele.
- **Selos:** as regras do azul dos servidores ficam em `/selo-azul`, no site. Nas contas, `criador` e `personalidade` (azul), `parceiro` (dourado: publishers, developers e empresas parceiras) e `staff` (vermelho: quem trabalha ou modera na plataforma). Nos servidores, `comunidade` (azul: segue as regras dos servidores) e `oficial` (dourado). Todos veem o selo ao lado do nome. Ele confirma um nome: `pessoas.nome_verificado` e `servidores.oficial_como` guardam qual, e com outro nome o selo não sai do banco. Volta com o nome de antes, ou quando a administração confirma o novo. Se o nome mudar enquanto ela decide, a resposta é 409. O selo preto e branco, `identidade`, vem de `pessoas.identidade_verificada` e só aparece em quem não tem outro. Ainda não há como verificar a identidade, e nada liga essa coluna.
- **Suspensão:** com um prazo em dias, que acaba sozinho, ou até a administração reativar. A pessoa recebe 401 em tudo o que usa a conta, com o motivo, o prazo e o e-mail para contestar, e não cria outra sessão. Nada é apagado. Juntar a conta suspensa a outra suspende a outra também.
- **Apagar:** é o mesmo que a própria pessoa faria, e não impede uma conta nova. A conta que administra não pode ser apagada nem suspensa.

## Denúncias

Dá para denunciar uma mensagem de conversa ou de canal, uma análise, um perfil e um servidor, com `POST /eu/denuncias`. Só entra o que a pessoa vê e não é dela, até 20 por dia. **Nenhuma denúncia remove, suspende ou bane sozinha, não importa quantas sejam:** quem decide é uma pessoa, no painel.

- **O que a administração vê:** uma cópia só do que foi denunciado, quem publicou, quem denunciou e o motivo. Nada do resto da conversa. As imagens são copiadas no Storage para `denuncias/`, e os endereços delas valem por uma hora.
- **Decisões:** `manter`, `remover` (só o que foi denunciado: a mensagem, a análise, a foto e a descrição do perfil, ou o servidor), `suspender`, de 1 a 365 dias, e `banir`, sem prazo. Todas pedem um motivo escrito. Banir por um crime exige o laudo da investigação, sempre no caso dos motivos `menor`, `intima` e `crime`. Até ele sair, dá para suspender e depois trocar pelo banimento.
- **O que as pessoas veem:** `GET /eu/denuncias` mostra a decisão e o motivo a quem denunciou e a quem teve o conteúdo removido, que nunca fica sabendo quem denunciou. Se nada foi feito, o autor não é avisado.
- **Contestação:** uma por decisão, de quem denunciou se o conteúdo foi mantido, ou do autor se foi removido. Ela volta à fila. O que já foi removido não volta sozinho.
- **Prazo:** a cópia sai 180 dias depois da decisão. As do motivo `menor` não saem sozinhas. Apagar uma conta não apaga as denúncias: só tira o vínculo com ela.

## Bloqueios

`PUT /eu/bloqueios/:id` desfaz a amizade e o pedido, encerra a ligação entre os dois, esconde a conversa e tira cada um das partidas do outro. A outra pessoa não é avisada, e o código de amigo de quem a bloqueou passa a não existir para ela. Nos servidores em comum, as mensagens dela chegam marcadas com `bloqueada`, para o aplicativo as esconder, e não contam como novas. Nenhum dos dois vê se o outro está online. O bloqueio não impede os dois de estarem na mesma sala de voz de um servidor.

## Saves

Os saves ficam no Google Drive de cada pessoa e nunca passam por aqui. O servidor só cuida da permissão, porque o segredo do Google não pode ir dentro do aplicativo:

1. O aplicativo abre `/drive/ligar`, com um desafio como o do login, e a pessoa deixa o Kymera criar arquivos no Drive (`drive.file`).
2. `POST /eu/drive` troca o código por uma chave de acesso de cerca de uma hora e pela renovação.
3. `POST /eu/drive/renovar` dá outra chave quando a primeira vence. Se a pessoa tiver tirado a permissão, a resposta é 409.

A renovação sai daqui cifrada e só volta a valer com a sessão da mesma conta. O banco não guarda nada disso. `/entrar/opcoes` diz em `drive` se este servidor tem as chaves do Google.

## RetroAchievements

O banco guarda a conta do RetroAchievements que a pessoa ligou, para ela valer em todos os aparelhos: `GET`, `PUT` e `DELETE /eu/retro`, com `usuario` e `chave`. A chave só lê, e fica cifrada com um segredo que não está no banco. Se ele mudar, a resposta é 409, e o aplicativo que ainda tem a chave a manda de novo. As conquistas não passam por aqui: cada aplicativo as busca no site.

## Amigos

O banco guarda, de cada conta: nome, foto, descrição, jogo da capa, formas de entrar (SteamID, número da conta Google ou Epic, e-mail), código de convite, situação, jogo aberto, resumo do perfil e o que ela esconde dele, música do Spotify de quem ligou a opção, hora do último aviso, pedidos e amizades. Não há histórico: cada aviso substitui o anterior. `DELETE /eu` apaga tudo.

- **Pedidos:** só com o código da pessoa, que ela pode trocar. Antes do aceite, os dois lados veem apenas nome e foto. Pedir, aceitar, recusar e desfazer avisam na hora os aplicativos abertos dos dois (`amigos`, no mesmo canal das conversas), sem dizer quem é, e um pedido novo também acorda o celular de quem o recebe. Repetir um pedido que já existe não avisa de novo.
- **Situação, jogo e descrição:** só para amigos aceitos. Quem está invisível fica no banco como quem fechou o Kymera, sem hora nem jogo.
- **Celular:** lê a lista por `GET /eu/amigos`, que não muda a situação, e diz o jogo aberto nele por `POST /eu/celular`. O jogo do computador vem primeiro, e quem está invisível no computador também fica no celular.
- **Música do Spotify:** só para amigos aceitos e só de quem ligou a opção. O computador a manda em `musica`, dentro de `POST /eu/presenca`, e ela vale por 7 minutos. O celular a manda em `POST /eu/musica`, com os segundos que faltam para ela acabar. Um aparelho em silêncio não apaga a música do outro. Quem está invisível não mostra nada.
- **Fechar o Kymera no computador:** ele manda `invisivel` com `saindo`, que tira a pessoa de online sem esconder o que ela mostra pelo celular.
- **Perfil completo:** `GET /eu/amigos/<id>/perfil`, só para amigos aceitos, devolve a capa e o resumo: nível, horas, quantidade de jogos, os 6 mais jogados, conquistas, platinas e as 3 mais raras. O aplicativo soma tudo no aparelho e manda em `PUT /eu/resumo`, no máximo a cada 10 minutos. O celular conhece menos jogos, então o resumo dele não troca um do computador com menos de 30 dias.
- **O que cada um esconde:** `PUT /eu/resumo/escondidas` recebe a lista das partes, e o que está nela nem sai do banco. Esconder as horas tira também o tempo de cada jogo, e esconder as horas ou as conquistas tira o progresso do nível, que deixaria calculá-las. Ao juntar contas, continua escondido o que qualquer uma escondia.
- **SteamID, e-mail e outros logins:** nunca vão para os amigos. Cada pessoa tem um número próprio no Kymera.

## Conversas

Só amigos aceitos trocam mensagens, com até 2.000 letras cada e 60 por minuto por pessoa. O banco guarda o texto, quem enviou, a hora e a última mensagem que cada um leu. O texto não é cifrado de ponta a ponta. Quem escreveu pode apagar, e a mensagem some para os dois. Desfazer a amizade esconde a conversa, e apagar uma das contas apaga a conversa inteira. Ao juntar contas, as conversas vêm junto.

Nas conversas e nos canais, cada pessoa pode pôr até 20 emojis diferentes em uma mensagem, e quem lê a mensagem vê quem reagiu.

O aviso de mensagem nova sai pelo [Supabase Realtime](https://supabase.com/docs/guides/realtime/broadcast), sem nenhum conteúdo: os aplicativos ouvem um canal próprio, com nome secreto, e buscam o resto aqui. `GET /eu/canal` diz o nome e a chave pública. Se o aviso falhar, a mensagem aparece na próxima busca. O plano grátis aceita 200 aplicativos ligados ao mesmo tempo e 100 avisos por segundo. Quem passar disso recebe as mensagens com até um minuto de atraso.

### Imagens e GIFs

Uma mensagem leva até 4 imagens ou um GIF, com ou sem texto.

- **Imagens:** o aplicativo desenha a foto de novo em WebP, o que tira o local e os outros dados da câmera, e faz uma cópia menor para a conversa. `POST /eu/imagens` recebe as duas em base64 e guarda no Supabase Storage, no lugar fechado `imagens`, antes de a mensagem sair. O servidor só aceita WebP e GIF de até 3 MB e recusa um WebP com dados da câmera. Uma imagem que se mexe vai como está.
- **Quem abre:** quem pode ler a mensagem recebe endereços assinados, que abrem sem senha e valem por sete dias. Eles servem a todos os leitores e são trocados quando faltam menos de dois dias.
- **Limites:** 50 MB por pessoa, 60 imagens por hora e 500 MB no total. O plano grátis do Supabase dá 1 GB de arquivos e [5 GB de tráfego por mês](https://supabase.com/docs/guides/platform/manage-your-usage/egress), somando todos os projetos da organização.
- **Apagar:** a mensagem, o canal, o servidor ou a conta apagados levam junto os arquivos. Se o Storage não responder, eles ficam em uma lista e saem depois. Uma imagem que não foi enviada em uma hora também sai.
- **GIFs:** o [KLIPY pede](https://docs.klipy.com/integration-requirements) que cada aplicativo busque e abra os GIFs direto dele, sem cópia no meio. Por isso, `GET /eu/canal` entrega a chave, que é feita para ficar nos aplicativos, e a mensagem guarda só o endereço do GIF. A busca usa o filtro de conteúdo mais forte. A chave de teste faz 100 buscas por hora, somando todos, e a de produção é pedida no mesmo painel.

Em `/saude`, `"gifs":true` diz que a chave está salva.

### Avisos no celular

Com o aplicativo fechado, o celular é acordado pelo [Firebase Cloud Messaging](https://firebase.google.com/docs/cloud-messaging), também sem conteúdo. Isso só liga com estes dois segredos no Supabase, do mesmo projeto do Firebase:

- `FIREBASE_ACCOUNT`: a chave privada da conta de serviço, em JSON. É secreta.
- `FIREBASE_APP`: o conteúdo do `google-services.json` do pacote `br.com.ornsoft.kymera`. É público, porque iria dentro do aplicativo.

A resposta de `/saude` tem `"firebase":true` quando os dois estão certos.

## Servidores

Cada pessoa entra em um servidor com um convite, que o dono ou um moderador cria e cancela. Não há busca pública. Cabem 250 pessoas em cada um. O dono muda e apaga o servidor, cuida dos canais e escolhe os moderadores. Os moderadores cuidam dos convites e das pessoas, e apagam mensagens de qualquer um.

Um convite é um código de oito letras e números, que também vira um link para `/convite/CÓDIGO` no site. Há três tipos:

- **Com prazo:** vale por uma hora, um dia ou sete dias, para quem tiver o link. Cabem 50 valendo por servidor.
- **Para um amigo:** vale por sete dias, uma vez só, e apenas para a pessoa convidada. O aplicativo o manda pela conversa.
- **Sem prazo:** um por servidor, até alguém cancelar ou criar outro.

Antes de aceitar, a pessoa vê o nome, o símbolo e quantas pessoas há no servidor. Remover alguém cancela todos os convites.

Toda sala de voz também tem um chat, com as mesmas regras dos canais de texto. Quem está no servidor pode:

- **Buscar:** `GET /eu/canais/:id/busca?texto=` acha as mensagens de um canal, sem diferenciar acentos nem maiúsculas.
- **Fixar:** só o dono e os moderadores, até 50 mensagens por canal. Todos veem as fixadas.
- **Silenciar:** só para si. As mensagens continuam chegando, sem contar como novas.

`GET /eu/servidores/:id/membros` mostra o papel, a situação e o jogo de cada membro, pelas mesmas regras dos amigos: quem está invisível aparece offline, e quem esconde o jogo não o mostra.

Os avisos na hora usam um canal secreto por servidor. Quando alguém sai ou é removido, o nome desse canal muda, para a pessoa não ouvir mais nada.

## Chamadas

A voz e a tela vão direto de um aparelho ao outro, por WebRTC, sem passar por este servidor. Ele confere quem pode entrar em cada sala, guarda só quem está nela agora e entrega a cada pessoa a descrição da conexão das outras, que não fica guardada. Quem entra vê se cada pessoa está com o microfone, a câmera ou a tela ligados. Cabem 8 pessoas por sala. Quem fica 150 segundos sem dar sinal sai dela.

Em uma conexão direta, quem está na sala consegue ver o IP das outras pessoas. Por isso os aplicativos já vêm com **Ocultar meu IP** ligado, e cada pessoa pode desligar. Com a opção, a chamada só passa por um servidor TURN, e os outros veem o endereço dele. Se ele falhar ou não estiver configurado, a chamada não conecta. O TURN também ajuda quem está em uma rede que não deixa ligar direto. Ele precisa de três segredos:

- `TURN_ENDERECO`: servidor e porta, como `turn.exemplo.com:3478`.
- `TURN_USERNAME` e `TURN_PASSWORD`: a conta nele. Os aplicativos recebem os três ao entrar em uma chamada, então use uma conta só para isso.

Qualquer serviço TURN serve. O Kymera não mede quanto ele gasta: escolha um plano que pare no limite, em vez de cobrar.

Em `/saude`, `"voz":true` diz que as chamadas estão ligadas, e `"rele":true`, que os três segredos estão salvos.

## Partidas

Uma partida tem jogo, nome, hora, vagas, quem vai e, se for de um servidor, o canal de voz. Quem a cria pode publicá-la em um canal de texto e convidar amigos: o convite é uma mensagem comum com o link `/partida/CÓDIGO`, e o aplicativo desenha o cartão. Por isso ele acorda o celular como qualquer mensagem.

- **Quem vê:** os convidados e, se ela foi publicada em um servidor, quem está nele. O código sozinho não mostra nada.
- **Limites:** até 20 partidas marcadas por pessoa, para os próximos 90 dias, com 2 a 20 vagas.
- **Fim:** some da lista 6 horas depois da hora marcada. É apagada quando alguém abre as partidas, a partir de 7 dias depois. Quem sai de um servidor sai das partidas dele.
- **Lembrete:** é do aplicativo, 10 minutos antes. O servidor não agenda nada.

## Jogos em comum

A lista de jogos só vem para o servidor se a pessoa escolher compartilhar, com os amigos ou também com quem está nos servidores dela. `POST /eu/comuns` devolve apenas os jogos que todos têm e compartilham, e quem ficou de fora por não compartilhar. Nunca diz o que uma pessoa tem e a outra não, e só responde a quem também compartilha. Parar de compartilhar apaga a lista na hora.

O nome do jogo, sem acentos nem sinais, liga o mesmo jogo em lojas diferentes. O celular só conhece os jogos da Steam, e ao mandar a lista não mexe nos outros.

## Página do jogo

- `GET /eu/jogos/:jogo/analises`, `PUT /eu/jogos/:jogo/analise`, `DELETE /eu/analises/:id` e `PUT /eu/analises/:id/voto`: análises escritas no Kymera. Cada conta tem uma por jogo e um voto por análise, e não vota na própria. A administração pode apagar qualquer uma.
- `GET /eu/alertas`, `PUT` e `DELETE /eu/jogos/:jogo/alerta`: até 50 alertas de preço por conta. O servidor só guarda o valor; quem confere o preço é o aplicativo.
- `GET /eu/jogos/:jogo/precos`: o menor preço no Brasil entre as lojas oficiais, guardado por uma hora. O GG.deals aceita mil jogos por hora. `ofertas` é `null` sem a `GGDEALS_KEY`. Em `/saude`, `"precos":true` diz que ela está salva.
- `GET /eu/jogos/:jogo/mods`: mods da Oficina da Steam, com a `STEAM_KEY`.

`:jogo` é o número do jogo na loja da Steam.

## Idiomas

O aplicativo em inglês envia `Kymera-Idioma: en`, e a página de entrada recebe `?idioma=en`. Sem isso, tudo continua em português, como nas versões antigas. O servidor usa o idioma no e-mail do código, na página de verificação e nos textos que pede à Steam. Os erros saem sempre em português, e o aplicativo os traduz.

## Banco

As tabelas e funções ficam em `supabase/migrations`. A sessão do Kymera não é do Supabase Auth, então os papéis públicos do banco (`anon` e `authenticated`) não têm acesso a nada, e um teste confere isso. Só a função `kymera` chega ao banco, com a chave secreta. Toda função nova em `public` precisa do mesmo `revoke`.

O plano grátis inclui 500 mil chamadas por mês. Uma pessoa com o aplicativo aberto faz de 20 a 60 por hora.

## Publicar

O banco e a função não são publicados sozinhos quando um PR é mesclado. Publique antes de mesclar uma versão do aplicativo que dependa deles. Com a [CLI do Supabase](https://supabase.com/docs/guides/functions/deploy), rode nesta pasta:

```sh
npx supabase db push
npx supabase functions deploy kymera --use-api
```

No plano grátis, o projeto é pausado após uma semana com pouco uso. Nesse caso, reative-o no painel.
