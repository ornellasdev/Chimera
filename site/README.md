# Site do Kymera Launcher

Cuida de <https://kymera.ornsoft.com.br> em um [Worker](https://developers.cloudflare.com/workers/) grátis do Cloudflare:

- `publico/` é a página, entregue sem gastar pedidos do Worker.
- `publico/selo-azul.html` diz o que um servidor precisa cumprir para ter o selo azul. A administração aprova cada pedido.
- `publico/verificar.html` é a página da [verificação humana](../servidor/README.md#verificação-humana) do login, a única com código. Ela abre no navegador e dentro dos aplicativos, e por isso tem regras próprias em `publico/_headers`.
- `worker.js` repassa `/api/*` à função `kymera` do Supabase, descrita em [`servidor/`](../servidor/README.md), e mostra `/convite/CÓDIGO`, a página que abre um convite de servidor no aplicativo. `/partida/CÓDIGO` faz o mesmo com uma partida, sem mostrar nada dela. O resto do domínio ornsoft.com.br não passa por aqui.

O plano grátis aceita 100 mil pedidos por dia em `/api`, somados todos os Workers da conta. Os registros do Cloudflare guardam só os erros do Worker, sem os endereços pedidos, porque o do login traz a conta Steam da pessoa.

## Testar

Com o Node.js 22.18 ou mais novo, sem instalar nada:

```sh
npm run teste
```

## Publicar

A página não é publicada sozinha quando um PR é mesclado. Com acesso à conta do Cloudflare, rode nesta pasta:

```sh
npx wrangler deploy
```
