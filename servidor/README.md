# Servidor do Kymera Launcher

Servidor em Node.js e TypeScript. Faz o login com a Steam e entrega o perfil e a biblioteca completa da conta ao aplicativo. Requer Node.js 22.18 ou mais novo, que roda TypeScript sem etapa de compilação.

```sh
npm install
cp .env.example .env   # preencha a chave da Steam e o segredo
npm run dev            # http://localhost:3000, reinicia a cada mudança
npm run tipos
npm run teste
```

Para usar o servidor local, abra o aplicativo com `KYMERA_SERVIDOR=http://localhost:3000 npm run dev`.

## Chaves

Este código é público. As chaves ficam só no `.env` do seu computador, que o Git ignora, e na configuração da hospedagem.

| Variável | Para quê |
|---|---|
| `STEAM_CHAVE` | Consultar a Steam. Os [termos](https://steamcommunity.com/dev/apiterms) proíbem compartilhá-la. |
| `SEGREDO` | Assinar os logins. Trocar o valor desconecta todo mundo. |
| `ENDERECO_PUBLICO` | Endereço do servidor na internet. No Render, é preenchido sozinho. |

## Login

1. O aplicativo sorteia um verificador, espera em `127.0.0.1` e abre `/entrar` no navegador com o hash dele.
2. A pessoa entra no site da Steam, que nunca mostra a senha ao Kymera.
3. O servidor confirma a resposta com a Steam e devolve ao aplicativo um código que vale 2 minutos.
4. O aplicativo troca o código e o verificador por uma sessão de 90 dias em `/sessao`.

O servidor não tem banco de dados e não grava nada sobre a pessoa. As respostas da Steam ficam na memória por 5 minutos. Como a sessão é só um texto assinado, sair apaga a sessão do computador, mas não a invalida no servidor antes do prazo.

## Publicar no Render

O arquivo [`render.yaml`](../render.yaml) descreve o serviço no plano grátis, que dorme após 15 minutos sem uso e leva cerca de um minuto para acordar.

1. Crie a chave em <https://steamcommunity.com/dev/apikey>.
2. No [Render](https://dashboard.render.com/blueprints), crie um Blueprint a partir deste repositório e cole a chave em `STEAM_CHAVE`.
3. Abra `/saude` no endereço criado. A resposta esperada é `{"ok":true}`.
4. Coloque o endereço em `SERVIDOR`, em `app/src/main/jogos-ipc.ts`.
