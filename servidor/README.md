# Servidor do Kymera Launcher

Faz o login com a Steam e entrega o perfil, a biblioteca completa e as conquistas da conta ao aplicativo. É uma [Edge Function](https://supabase.com/docs/guides/functions) do Supabase, em TypeScript, no projeto Kymera. O aplicativo chega a ela por `https://kymera.ornsoft.com.br/api`, que o [`site/`](../site/README.md) repassa ao Supabase.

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
| `SUPABASE_SECRET_KEYS` | Assinar os logins. O Supabase cria e preenche sozinho; trocar a chave `default` desconecta todo mundo. |
| `ENDERECO_PUBLICO` | Opcional. Troca o endereço público do servidor, sem barra no fim. Vazio, vale `https://kymera.ornsoft.com.br/api`. |

Para configurar a chave da Steam:

1. Crie a chave em <https://steamcommunity.com/dev/apikey>, com o domínio `kymera.ornsoft.com.br`.
2. Salve em [Edge Functions > Secrets](https://supabase.com/dashboard/project/olozgyqhgdthybrihfnj/functions/secrets), com o nome `STEAM_KEY`.
3. Abra [`/saude`](https://kymera.ornsoft.com.br/api/saude). A resposta é `{"ok":true}` com a chave salva e `{"ok":false}` sem ela.

## Login

1. O aplicativo sorteia um verificador e abre `/entrar` no navegador com o hash dele.
2. A pessoa entra no site da Steam, que nunca mostra a senha ao Kymera.
3. O servidor confirma a resposta com a Steam e devolve ao aplicativo um código que vale 2 minutos.
4. O aplicativo troca o código e o verificador por uma sessão de 90 dias em `/sessao`.

No passo 3, o navegador entrega o código em `127.0.0.1`, que é o próprio computador da pessoa. O aplicativo só escuta ali durante o login, e ninguém precisa configurar nada.

O servidor ainda não usa o banco de dados e não grava nada sobre a pessoa. As respostas da Steam ficam na memória por até 5 minutos. Como a sessão é só um texto assinado, sair apaga a sessão do computador, mas não a invalida no servidor antes do prazo.

## Publicar

A função não é publicada sozinha quando um PR é mesclado. Com a [CLI do Supabase](https://supabase.com/docs/guides/functions/deploy), rode nesta pasta:

```sh
npx supabase functions deploy kymera --use-api
```

No plano grátis, o projeto é pausado após uma semana com pouco uso. Nesse caso, reative-o no painel.
