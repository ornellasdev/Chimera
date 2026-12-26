import { useState } from 'react'
import { normalizar } from '../formato'
import { t } from '../../../compartilhado/idioma'

/** Os mais usados em conversas de jogo, com as palavras que os acham. */
const EMOJIS: [string, string][] = [
  ['👍', t('joia sim ok')],
  ['❤️', t('coração amor')],
  ['😂', t('rindo chorando de rir')],
  ['🔥', t('fogo chama')],
  ['🎉', t('festa parabéns')],
  ['😮', t('surpresa uau')],
  ['😢', t('triste chorando')],
  ['👏', t('palmas aplauso')],
  ['🙏', t('por favor obrigado')],
  ['👀', t('olhos olhando')],
  ['💀', t('caveira morri')],
  ['😎', t('óculos legal')],
  ['😀', t('sorriso feliz')],
  ['😄', t('sorriso alegre')],
  ['😁', t('sorriso dentes')],
  ['😅', t('suor alívio')],
  ['🤣', t('gargalhada rolando')],
  ['🙂', t('sorriso leve')],
  ['😉', t('piscada')],
  ['😊', t('corado feliz')],
  ['😍', t('apaixonado olhos de coração')],
  ['🥰', t('carinho corações')],
  ['😘', t('beijo')],
  ['😋', t('gostoso língua')],
  ['😜', t('brincadeira língua')],
  ['🤔', t('pensando dúvida')],
  ['🤨', t('desconfiado sobrancelha')],
  ['😐', t('neutro sério')],
  ['😑', t('sem expressão')],
  ['🙄', t('revirar os olhos')],
  ['😏', t('malícia')],
  ['😴', t('dormindo sono')],
  ['🥱', t('bocejo sono')],
  ['🤯', t('cabeça explodindo')],
  ['🥳', t('festa chapéu')],
  ['🤩', t('estrelas nos olhos')],
  ['😭', t('chorando muito')],
  ['😤', t('bufando')],
  ['😡', t('raiva bravo')],
  ['🤬', t('xingando raiva')],
  ['😱', t('grito medo')],
  ['😨', t('medo assustado')],
  ['😬', t('careta tenso')],
  ['🥺', t('pedindo carente')],
  ['😇', t('anjo santo')],
  ['🤡', t('palhaço')],
  ['👻', t('fantasma')],
  ['👽', t('alienígena et')],
  ['🤖', t('robô bot')],
  ['👾', t('invasor jogo')],
  ['💩', t('cocô')],
  ['😈', t('diabo')],
  ['👎', t('não ruim')],
  ['👌', t('certo perfeito')],
  ['🤝', t('acordo aperto de mão')],
  ['✌️', t('paz vitória')],
  ['🤞', t('dedos cruzados sorte')],
  ['🤙', t('me liga beleza')],
  ['💪', t('força músculo')],
  ['👋', t('oi tchau aceno')],
  ['✋', t('mão pare')],
  ['🫡', t('continência')],
  ['🤷', t('não sei ombros')],
  ['🤦', t('mão no rosto')],
  ['🎮', t('controle jogo videogame')],
  ['🕹️', t('fliperama jogo')],
  ['🎯', t('alvo mira')],
  ['🏆', t('troféu campeão')],
  ['🥇', t('medalha primeiro')],
  ['⚔️', t('espadas luta')],
  ['🛡️', t('escudo defesa')],
  ['🏹', t('arco flecha')],
  ['🔫', t('arma pistola')],
  ['💣', t('bomba')],
  ['💥', t('explosão')],
  ['⚡', t('raio rápido')],
  ['✨', t('brilho')],
  ['⭐', t('estrela')],
  ['💎', t('diamante')],
  ['🪙', t('moeda dinheiro')],
  ['👑', t('coroa rei')],
  ['🐉', t('dragão')],
  ['🐺', t('lobo')],
  ['🦊', t('raposa')],
  ['🐱', t('gato')],
  ['🐶', t('cachorro')],
  ['🍄', t('cogumelo')],
  ['🌙', t('lua noite')],
  ['🌅', t('pôr do sol')],
  ['🚗', t('carro corrida')],
  ['🚀', t('foguete')],
  ['🎵', t('música')],
  ['🎧', t('fone música')],
  ['📷', t('foto câmera')],
  ['🍕', t('pizza comida')],
  ['🍿', t('pipoca filme')],
  ['☕', t('café')],
  ['🍻', t('cerveja brinde')],
  ['⏰', t('relógio hora')],
  ['✅', t('certo feito')],
  ['❌', t('errado não')],
  ['❓', t('pergunta dúvida')],
  ['❗', t('atenção')],
  ['💯', t('cem perfeito')],
  ['💜', t('coração roxo')],
  ['💚', t('coração verde')],
  ['💙', t('coração azul')],
  ['🖤', t('coração preto')],
  ['💔', t('coração partido')]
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
        placeholder={t('Buscar emoji')}
        aria-label={t('Buscar emoji')}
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
        {achados.length === 0 && <p>{t('Nenhum emoji com esse nome.')}</p>}
      </div>
    </div>
  )
}
