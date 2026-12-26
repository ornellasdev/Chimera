# Sons do Kymera

Quatro efeitos sonoros originais para notificações, sintetizados para esta identidade sonora. O arquivo WAV é a versão sem perdas. A versão OGG é compacta para prévias e uso em software.

| Evento | Arquivo | Descrição |
|---|---|---|
| Mensagem de chat | `chat.wav`, `chat.ogg` | Dois toques curtos e suaves |
| Notificação geral | `geral.wav`, `geral.ogg` | Toque único, grave e acolhedor |
| Conquista | `conquista.wav`, `conquista.ogg` | Pequena melodia ascendente de cristal com reverberação |
| Platina | `platina.wav`, `platina.ogg` | Versão mais longa, com resolução musical adicional |

O código Python em [src/compose.py](src/compose.py) recria os WAV em 48 kHz e requer NumPy e SciPy.

## Sons da chamada

[src/chamada.py](src/chamada.py) cria os sons abaixo, já em OGG, sem nenhuma gravação. Requer NumPy e ffmpeg. Para trocar um deles, basta substituir o arquivo, com o mesmo nome.

| Lugar | Sons |
|---|---|
| `OGG/toque.ogg` | O toque de quem recebe uma ligação. Tem 3 segundos, com o silêncio do fim, e se repete até a pessoa responder |
| `OGG/chamada` | `entrou`, `saiu`, `caiu` (a conexão caiu) e `voltou` (a conexão ou a pessoa voltou), no mesmo tom de `geral` |
| `OGG/efeitos` | Os 12 efeitos que as pessoas tocam na sala de voz |
