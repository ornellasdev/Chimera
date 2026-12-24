import { useState } from 'react'
import { normalizar } from '../formato'

/** Os mais usados em conversas de jogo, com as palavras que os acham. */
const EMOJIS: [string, string][] = [
  ['👍', 'joia sim ok'],
  ['❤️', 'coração amor'],
  ['😂', 'rindo chorando de rir'],
  ['🔥', 'fogo chama'],
  ['🎉', 'festa parabéns'],
  ['😮', 'surpresa uau'],
  ['😢', 'triste chorando'],
  ['👏', 'palmas aplauso'],
  ['🙏', 'por favor obrigado'],
  ['👀', 'olhos olhando'],
  ['💀', 'caveira morri'],
  ['😎', 'óculos legal'],
  ['😀', 'sorriso feliz'],
  ['😄', 'sorriso alegre'],
  ['😁', 'sorriso dentes'],
  ['😅', 'suor alívio'],
  ['🤣', 'gargalhada rolando'],
  ['🙂', 'sorriso leve'],
  ['😉', 'piscada'],
  ['😊', 'corado feliz'],
  ['😍', 'apaixonado olhos de coração'],
  ['🥰', 'carinho corações'],
  ['😘', 'beijo'],
  ['😋', 'gostoso língua'],
  ['😜', 'brincadeira língua'],
  ['🤔', 'pensando dúvida'],
  ['🤨', 'desconfiado sobrancelha'],
  ['😐', 'neutro sério'],
  ['😑', 'sem expressão'],
  ['🙄', 'revirar os olhos'],
  ['😏', 'malícia'],
  ['😴', 'dormindo sono'],
  ['🥱', 'bocejo sono'],
  ['🤯', 'cabeça explodindo'],
  ['🥳', 'festa chapéu'],
  ['🤩', 'estrelas nos olhos'],
  ['😭', 'chorando muito'],
  ['😤', 'bufando'],
  ['😡', 'raiva bravo'],
  ['🤬', 'xingando raiva'],
  ['😱', 'grito medo'],
  ['😨', 'medo assustado'],
  ['😬', 'careta tenso'],
  ['🥺', 'pedindo carente'],
  ['😇', 'anjo santo'],
  ['🤡', 'palhaço'],
  ['👻', 'fantasma'],
  ['👽', 'alienígena et'],
  ['🤖', 'robô bot'],
  ['👾', 'invasor jogo'],
  ['💩', 'cocô'],
  ['😈', 'diabo'],
  ['👎', 'não ruim'],
  ['👌', 'certo perfeito'],
  ['🤝', 'acordo aperto de mão'],
  ['✌️', 'paz vitória'],
  ['🤞', 'dedos cruzados sorte'],
  ['🤙', 'me liga beleza'],
  ['💪', 'força músculo'],
  ['👋', 'oi tchau aceno'],
  ['✋', 'mão pare'],
  ['🫡', 'continência'],
  ['🤷', 'não sei ombros'],
  ['🤦', 'mão no rosto'],
  ['🎮', 'controle jogo videogame'],
  ['🕹️', 'fliperama jogo'],
  ['🎯', 'alvo mira'],
  ['🏆', 'troféu campeão'],
  ['🥇', 'medalha primeiro'],
  ['⚔️', 'espadas luta'],
  ['🛡️', 'escudo defesa'],
  ['🏹', 'arco flecha'],
  ['🔫', 'arma pistola'],
  ['💣', 'bomba'],
  ['💥', 'explosão'],
  ['⚡', 'raio rápido'],
  ['✨', 'brilho'],
  ['⭐', 'estrela'],
  ['💎', 'diamante'],
  ['🪙', 'moeda dinheiro'],
  ['👑', 'coroa rei'],
  ['🐉', 'dragão'],
  ['🐺', 'lobo'],
  ['🦊', 'raposa'],
  ['🐱', 'gato'],
  ['🐶', 'cachorro'],
  ['🍄', 'cogumelo'],
  ['🌙', 'lua noite'],
  ['🌅', 'pôr do sol'],
  ['🚗', 'carro corrida'],
  ['🚀', 'foguete'],
  ['🎵', 'música'],
  ['🎧', 'fone música'],
  ['📷', 'foto câmera'],
  ['🍕', 'pizza comida'],
  ['🍿', 'pipoca filme'],
  ['☕', 'café'],
  ['🍻', 'cerveja brinde'],
  ['⏰', 'relógio hora'],
  ['✅', 'certo feito'],
  ['❌', 'errado não'],
  ['❓', 'pergunta dúvida'],
  ['❗', 'atenção'],
  ['💯', 'cem perfeito'],
  ['💜', 'coração roxo'],
  ['💚', 'coração verde'],
  ['💙', 'coração azul'],
  ['🖤', 'coração preto'],
  ['💔', 'coração partido']
]

/** Os emojis e a busca, dentro de um quadro do `Menu`. Clicar em um fecha o quadro. */
export function EscolherEmoji({ aoEscolher }: { aoEscolher: (emoji: string) => void }) {
  const [busca, setBusca] = useState('')
  const termo = normalizar(busca.trim())
  const achados = EMOJIS.filter(([, nomes]) => normalizar(nomes).includes(termo))
  return (
    <div className="emojis">
      <input
        type="search"
        placeholder="Buscar emoji"
        aria-label="Buscar emoji"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        // Dentro do formulário da mensagem, Enter enviaria o que está no campo dela.
        onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
      />
      <div>
        {achados.map(([emoji, nomes]) => (
          <button key={emoji} type="button" title={nomes} aria-label={nomes} onClick={() => aoEscolher(emoji)}>
            {emoji}
          </button>
        ))}
        {achados.length === 0 && <p>Nenhum emoji com esse nome.</p>}
      </div>
    </div>
  )
}
