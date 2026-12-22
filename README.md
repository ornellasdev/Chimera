# Chimera

**Biblioteca de jogos, comunidade e perfil gamer em um só lugar.**

O Chimera está sendo planejado como um launcher social para PC. A visão combina uma biblioteca universal, perfis gamer e comunidades com servidores de texto e voz.

> **Estado do projeto**
> Este repositório reúne conceitos visuais e sons originais. O aplicativo, as integrações e a infraestrutura ainda não foram implementados. As telas contêm dados, preços e exemplos ilustrativos.

![Tela inicial conceitual do Chimera](conceitos/Chimera-Inicio-Hibrido.png)

## Navegação

- [Galeria de imagens e logo](conceitos/README.md)
- [Sons de notificação](Sons/README.md)
- [Logo em SVG](conceitos/Chimera-02.svg)
- [Conceito da biblioteca](conceitos/Chimera-Biblioteca.png)
- [Conceito de servidor](conceitos/Chimera-Servidor-Chat.png)
- [Conceito do overlay](conceitos/Chimera-Overlay-Aberto.png)

## Visão do produto

### Launcher e biblioteca

- Começar pelo **PC**, com suporte planejado a Windows. Linux e SteamOS podem vir em uma etapa posterior.
- Unificar bibliotecas de outros launchers e importar jogos locais.
- Permitir que o jogador associe executáveis externos, emuladores e recompilações.
- Deixar o usuário adicionar arquivos torrent ou links magnet próprios. O Chimera não pretende fornecer arquivos de jogos.
- Exibir informações do jogo, progresso, conquistas, análises da comunidade e jogos que os amigos compartilham.
- Comparar preços e abrir ofertas de lojas oficiais ou revendedores autorizados. A comparação deve indicar região, plataforma, edição e horário de atualização.
- Oferecer uma interface **Big Picture** navegável pelo controle.

### Perfil gamer

O perfil deverá reunir horas jogadas, jogos, conquistas, platinas e progresso entre as plataformas que autorizarem esse acesso. As vitrines poderão ser reorganizadas e ocultadas. As configurações de privacidade permitirão controlar o que cada pessoa vê.

A personalização premium planejada inclui editor de perfil, imagens animadas e temas. Os sons de notificação distinguem mensagens, avisos gerais e conquistas. O som de conquista segue uma direção mágica com sinos e uma pequena melodia crescente.

### Comunidade

- Servidores com categorias, canais de texto e voz, cargos, permissões, convites e eventos.
- Chat individual e em grupo, webcam, transmissão de tela e controles individuais de áudio.
- Partidas agendadas a partir de jogos em comum entre as pessoas convidadas.
- Multiview para acompanhar transmissões simultâneas, com destaque e volume por tela.
- Overlay opcional com chat, chamadas, conquistas, transmissões e estatísticas de desempenho durante o jogo.

### Saves

O plano inicial prevê backup e sincronização de saves usando a conta de Google Drive do próprio jogador. A integração depende da implementação do login e das permissões OAuth do Google.

## Planos e valores discutidos

Os valores abaixo são propostas do brainstorming e precisam ser revistos antes de qualquer lançamento. Os benefícios e a transmissão em 4K dependem de testes técnicos e de custos de infraestrutura.

| Plano | Brasil, mensal | EUA, mensal | Boosts incluídos |
|---|---:|---:|---:|
| Gratuito | Grátis | Grátis | 0 |
| Chimera+ Lite | R$ 6,90 | US$ 5 | 0 |
| Chimera+ | R$ 24,90 | US$ 10 | 4 |
| Chimera Pro | R$ 49,90 | US$ 20 | 6 |

O plano anual discutido para o Brasil é R$ 69 para Lite, R$ 249 para Chimera+ e R$ 499 para Pro. Nos EUA, os valores sugeridos são US$ 50, US$ 100 e US$ 200 por ano.

Os **Chimera Boosts** apoiam servidores e liberam melhorias coletivas. Os boosts mensais da assinatura ficam ativos enquanto ela estiver vigente e não acumulam entre meses. No Brasil, o preço sugerido para um Boost adicional é R$ 6,90. Nos EUA, US$ 5.

## Materiais deste repositório

- `conceitos/` contém os PNGs das telas e o símbolo vetorial aprovado.
- `Sons/WAV/` contém as versões PCM originais em 48 kHz.
- `Sons/OGG/` contém versões compactas dos sons.
- `Sons/src/compose.py` recria as versões WAV com Python, NumPy e SciPy.
- `Sons/README.md` descreve cada efeito sonoro.

## Próximas etapas de produto

1. Detalhar o escopo do MVP para PC.
2. Validar as integrações com launchers e serviços externos.
3. Prototipar a biblioteca, o perfil e os servidores como interfaces navegáveis.
4. Medir o custo de voz e transmissão antes de finalizar os planos.
5. Definir privacidade, segurança e moderação para a camada social.

As etapas ainda são planejamento. Os arquivos presentes são materiais de referência, não funcionalidades executáveis.
