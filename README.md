# Kymera Launcher

**Biblioteca de jogos, comunidade e perfil gamer em um só lugar.**

Kymera Launcher, ou só Kymera, é a proposta de um launcher social para PC, juntando bibliotecas de jogos, páginas de jogos, perfis e comunidade. A identidade visual parte da Quimera da mitologia grega, com tratamento minimalista, tecnológico e elegante.

O projeto já se chamou Chimera e Kimera. O nome antigo e a logo antiga ainda aparecem nas imagens das telas e no endereço do repositório.

> **Estado atual: Alpha**
> O Kymera já funciona no Windows, no Linux e no Android, mas ainda está em construção, com partes que podem falhar ou mudar. O aplicativo de computador está em [`app/`](app/README.md), o de celular em [`android/`](android/README.md) e o servidor em [`servidor/`](servidor/README.md). Os prints desta página são mockups: números, nomes, estados e preços exibidos neles são exemplos ilustrativos.

## Visão rápida

- Launcher para PC com biblioteca unificada e suporte a jogos locais.
- Páginas de jogos com informações, análises, progresso e comparação de ofertas legais.
- Perfil gamer com horas, jogos mais jogados, conquistas e conclusão dos jogos.
- Servidores, mensagens, voz, webcam e transmissão de tela.
- Saves sincronizados com o Google Drive do próprio jogador.
- Assinaturas Kymera+ e Kymera Pro, com personalização, Boosts e transmissão 4K planejada no Pro.
- Interface Big Picture planejada para jogar com controle.

## Conceitos visuais

As telas abaixo mostram o que já foi desenhado. Elas são referências de produto, não telas de um aplicativo funcional.

### Identidade e tela inicial

A marca usa a Quimera como referência mitológica: as três cabeças saem de um só corpo, que forma um K. A cabra é a haste, o leão é o braço de cima e a serpente é a perna. A direção aprovada é elegante, tecnológica e minimalista.

[Abrir o símbolo vetorial em SVG](conceitos/Kymera-01.svg).

<p align="center"><img src="conceitos/Kymera-01.png" alt="Símbolo da marca Kymera" width="220"></p>
<p align="center"><img src="conceitos/Kymera-01-previa.png" alt="Prévia da logo Kymera sobre fundo grafite" width="720"></p>

A tela inicial combina a biblioteca e as áreas sociais do launcher.

<p align="center"><img src="conceitos/Chimera-Inicio-Hibrido.png" alt="Tela inicial híbrida do Kymera" width="900"></p>

### Launcher e biblioteca

A biblioteca deverá reunir jogos de outros launchers e títulos adicionados localmente. A primeira etapa do produto será para PC; a lista de sistemas operacionais e conectores será definida durante a implementação. Uma interface Big Picture navegável por controle também faz parte da visão, mas ainda não tem mockup próprio.

<p align="center"><img src="conceitos/Chimera-Biblioteca.png" alt="Biblioteca universal do Kymera" width="900"></p>

O jogador adiciona um jogo instalado pelo executável e, se precisar, escolhe outro programa para abri-lo.

### Clássicos e preservação

Os jogos antigos fazem parte da história dos videogames, e muitos ficaram presos a consoles que já não são fabricados. O Kymera quer ajudar as próximas gerações a conhecer essa história: a pessoa joga as próprias cópias no emulador que escolher e, com a conta do RetroAchievements, acompanha as conquistas delas.

O Kymera não hospeda jogos, não fornece emuladores nem ROMs e não indica onde baixá-los. Um jogo fora de venda continua protegido por direitos autorais, então cada pessoa deve usar só as cópias que tem autorização para usar.

### Página do jogo, análises e preços

A página de um jogo deverá reunir informações, progresso, conquistas e opiniões da comunidade. O comparador deve mostrar onde comprar legalmente, o preço por plataforma e região e qual oferta está melhor no momento, identificando edição e horário da consulta.

<p align="center"><img src="conceitos/Chimera-Elden-Ring.png" alt="Página de jogo no Kymera" width="900"></p>

<p align="center"><img src="conceitos/Chimera-Elden-Ring-Visao-Geral.png" alt="Visão geral do jogo e comparação de ofertas" width="900"></p>

<p align="center"><img src="conceitos/Chimera-Onde-Comprar.png" alt="Comparador de lojas e preços" width="900"></p>

<p align="center"><img src="conceitos/Chimera-Analises.png" alt="Análises da comunidade sobre o jogo" width="900"></p>

### Perfil e progresso

O perfil, inspirado na apresentação de perfis da Steam, deverá exibir horas jogadas no total, jogos mais jogados, conquistas liberadas e o progresso de conclusão de cada jogo. O nível da conta deve refletir o avanço e a conclusão dos jogos, incluindo o marco de 100%.

A visão futura inclui dados de PlayStation, Xbox e Nintendo, como horas, percentual concluído e conquistas. A disponibilidade dependerá das APIs e permissões oferecidas por cada plataforma.

No Kymera+, a pessoa poderá editar o perfil e usar GIFs como imagem de perfil. As vitrines de jogos e conquistas poderão ser organizadas para destacar o que ela quiser mostrar.

<p align="center"><img src="conceitos/Chimera-Perfil.png" alt="Perfil gamer no Kymera" width="900"></p>

<p align="center"><img src="conceitos/Chimera-Vitrines.png" alt="Edição das vitrines do perfil" width="900"></p>

### Servidores e comunidade

A área social prevê servidores completos, com canais de texto e voz, além de conversas individuais e em grupo. Nas salas de voz, a proposta inclui webcam, compartilhamento de tela e controles de áudio.

<p align="center"><img src="conceitos/Chimera-Servidor-Chat.png" alt="Chat de texto dentro de um servidor" width="900"></p>

A descoberta de jogos em comum pode ajudar a organizar uma partida com outras pessoas.

<p align="center"><img src="conceitos/Chimera-Servidor-Jogos.png" alt="Jogos em comum entre membros do servidor" width="900"></p>

<p align="center"><img src="conceitos/Chimera-Servidor-Criar-Partida.png" alt="Criar uma partida com membros do servidor" width="900"></p>

<p align="center"><img src="conceitos/Chimera-Sala-de-Voz.png" alt="Sala de voz e vídeo do Kymera" width="900"></p>

A transmissão de tela poderá ser vista em uma janela em destaque ou em Multiview, acompanhando várias transmissões ao mesmo tempo.

<p align="center"><img src="conceitos/Chimera-Transmissao.png" alt="Transmissão de tela em destaque" width="900"></p>

<p align="center"><img src="conceitos/Chimera-Multiview.png" alt="Multiview com transmissões simultâneas" width="900"></p>

Em servidores, os emojis personalizados serão um benefício exclusivo do Kymera+. Os **Kymera Boosts** servem para apoiar servidores e liberar melhorias coletivas.

### Kymera Overlay

O overlay deixa usar chat, chamada, transmissões e conquistas sem sair do jogo, com `Ctrl+Shift+O`. O que a pessoa fixar continua por cima do jogo, e cada jogo pode ter os próprios ajustes. Os detalhes e os limites estão no [README do aplicativo](app/README.md#overlay). As imagens abaixo são os conceitos.

<p align="center"><img src="conceitos/Chimera-Overlay-Aberto.png" alt="Overlay aberto durante o jogo" width="900"></p>

<p align="center"><img src="conceitos/Chimera-Overlay-Compacto.png" alt="Overlay compacto sobre o jogo" width="900"></p>

<p align="center"><img src="conceitos/Chimera-Overlay-Ajustes.png" alt="Configurações do Kymera Overlay" width="900"></p>

### Saves e notificações

Cada pessoa guarda os próprios saves na conta dela no Google Drive. O aplicativo faz o backup quando um jogo fecha, mostra o histórico e restaura em outro computador. Os detalhes estão em [`app/`](app/README.md#saves). Ainda não existe um print dessa área.

Os sons de chat, avisos gerais e conquistas serão diferentes. O efeito de conquista tem uma direção mágica, com sinos e uma pequena melodia crescente. Há também um som próprio para platina. Os arquivos de áudio estão em [Sons](Sons/README.md); não há telas de notificações desenhadas até o momento.

## Planos discutidos

Estes valores e benefícios são propostas do brainstorming, não preços publicados. Os valores regionais precisam ser validados antes do lançamento. Kymera+ e Pro não têm uma camada Pro Max; a proposta atual é manter três níveis pagos e uma opção gratuita.

| Plano | Brasil, mensal | EUA, mensal | Boosts incluídos | Benefício definido |
|---|---:|---:|---:|---|
| Gratuito | Grátis | Grátis | 0 | Recursos básicos do launcher e da comunidade |
| Kymera+ Lite | R$ 6,90 | US$ 5 | 0 | Entrada paga; demais benefícios a definir |
| Kymera+ | R$ 24,90 | US$ 10 | 4 | Edição de perfil, avatar em GIF e emojis personalizados por servidor |
| Kymera Pro | R$ 49,90 | US$ 20 | 6 | Transmissão em até 4K, sujeita a validação técnica |

Valores anuais discutidos: Brasil — R$ 69 para Lite, R$ 249 para Kymera+ e R$ 499 para Pro; EUA — US$ 50, US$ 100 e US$ 200, respectivamente. Um Boost adicional foi discutido por R$ 6,90 no Brasil e US$ 5 nos EUA. Boosts mensais ficam ativos durante a assinatura e não acumulam para os meses seguintes.

## Escopo e dependências

- **Primeiro lançamento:** PC. Integrações com PlayStation, Xbox e Nintendo são uma visão futura, condicionada ao acesso oficial a dados e às permissões de cada conta.
- **Biblioteca externa:** integrações com outros launchers e importação de jogos locais ainda precisam ser especificadas e implementadas.
- **Fontes adicionadas pelo usuário:** o conceito permite registrar executáveis e outros arquivos fornecidos pela própria pessoa. O Kymera não hospeda nem entrega arquivos de jogos.
- **Saves:** o armazenamento é da conta Google Drive do usuário, com o consentimento dele. Para abrir a todos, o aplicativo precisa ser publicado no Google Cloud.
- **Voz, vídeo e streaming:** os custos de servidores, largura de banda e transmissão precisam ser medidos antes de confirmar limites dos planos.
- **Privacidade e segurança:** perfis, mensagens, servidores e integrações precisam de regras próprias de consentimento, moderação e proteção de conta.

## Arquivos do repositório

- [`app/`](app/README.md) — aplicativo em Electron e TypeScript, em construção.
- [`android/`](android/README.md) — aplicativo para celular Android, ajustado para os Samsung Galaxy, em construção.
- [`servidor/`](servidor/README.md) — servidor em TypeScript, no Supabase, com o login, as contas e os amigos.
- [`site/`](site/README.md) — página do Kymera em <https://kymera.ornsoft.com.br> e endereço público do servidor.
- [`conceitos/`](conceitos/README.md) — galeria e arquivos da identidade visual.
- [`Sons/`](Sons/README.md) — sons originais de chat, avisos, conquista e platina, em WAV e OGG.
- [`Sons/src/compose.py`](Sons/src/compose.py) — script para compor as versões WAV.

## Próximos passos

1. Definir o MVP de PC e os sistemas operacionais suportados.
2. Especificar as integrações com launchers, lojas e serviços de terceiros.
3. Prototipar Big Picture e fluxos de descoberta de jogos.
4. Estimar infraestrutura de voz, vídeo e streaming, incluindo a opção 4K do Pro.
5. Definir privacidade, moderação, segurança e critérios de sincronização.

## Licença

O Kymera Launcher usa a [Apache License 2.0 com a Commons Clause](LICENSE): você pode usar, modificar e compartilhar, mas não pode vender. As versões publicadas antes desta mudança continuam sob a GPLv3.

Marcas e imagens de jogos e lojas que aparecem nos conceitos pertencem aos seus donos e não são cobertas por esta licença.

O projeto não aceita pull requests externos; veja [CONTRIBUTING.md](CONTRIBUTING.md).
