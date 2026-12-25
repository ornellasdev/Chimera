import { ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-react'
import { useState } from 'react'
import type { GifNaTela, ImagemNaTela, MensagemNaTela } from '../../../compartilhado/api'
import type { ImagemPronta } from '../imagens'
import { Janela } from './jogo/Janela'
import { t } from '../../../compartilhado/idioma'

/** O maior lugar que uma imagem ocupa na conversa. */
const LARGURA = 420
const ALTURA = 340
/** Uma imagem muito comprida ou muito larga aparece cortada, e inteira ao abrir. */
const PROPORCAO_MINIMA = 0.5
const PROPORCAO_MAXIMA = 3

/** O lugar já nasce do tamanho certo, para a conversa não pular quando a imagem chega. */
function medir({ largura, altura }: { largura: number; altura: number }) {
  const proporcao = Math.min(PROPORCAO_MAXIMA, Math.max(PROPORCAO_MINIMA, largura / altura))
  return { width: Math.round(Math.min(LARGURA, ALTURA * proporcao, largura)), aspectRatio: proporcao }
}

interface Props {
  mensagem: Pick<MensagemNaTela, 'imagens' | 'gif'>
  /** Quem enviou, para o leitor de tela. */
  autor: string
  /** Busca a mensagem de novo, porque os endereços vencem. */
  aoRecarregar?: () => void
}

/** As imagens e o GIF de uma mensagem. */
export function AnexosDaMensagem({ mensagem: { imagens = [], gif }, autor, aoRecarregar }: Props) {
  const [aberta, setAberta] = useState<number | null>(null)
  const atual = aberta === null ? undefined : imagens[aberta]
  const andar = (passo: number) => setAberta((a) => (a === null ? a : (a + passo + imagens.length) % imagens.length))
  const nomear = (i: number) => t('Imagem {valor}de {autor}', { valor: imagens.length > 1 ? t('{i} de {quantos} ', { i: i + 1, quantos: imagens.length }) : '', autor })
  return (
    <>
      {imagens.length > 0 && (
        <div className={imagens.length > 1 ? `anexos lado-a-lado de-${imagens.length}` : 'anexos'}>
          {imagens.map((imagem, i) => (
            // A imagem que acabou de ir continua na tela enquanto a do servidor chega.
            <Imagem key={i} imagem={imagem} nome={nomear(i)} sozinha={imagens.length === 1} aoAbrir={() => setAberta(i)} aoRecarregar={aoRecarregar} />
          ))}
        </div>
      )}
      {gif && <Gif gif={gif} />}
      {atual?.endereco && (
        <Janela
          titulo={nomear(aberta!)}
          aoFechar={() => setAberta(null)}
          aoTeclar={(tecla) => {
            if (tecla === 'ArrowLeft') andar(-1)
            if (tecla === 'ArrowRight') andar(1)
          }}
        >
          <img
            key={atual.id}
            className="inteira"
            src={atual.endereco}
            width={atual.largura}
            height={atual.altura}
            alt={nomear(aberta!)}
            // A cópia menor aparece enquanto a inteira chega.
            style={{ backgroundImage: atual.previa ? `url("${atual.previa}")` : undefined }}
          />
          {imagens.length > 1 && (
            <div className="passar">
              <button type="button" className="icone" aria-label={t('Imagem anterior')} onClick={() => andar(-1)}>
                <ChevronLeft aria-hidden size={26} />
              </button>
              <button type="button" className="icone" aria-label={t('Próxima imagem')} onClick={() => andar(1)}>
                <ChevronRight aria-hidden size={26} />
              </button>
            </div>
          )}
        </Janela>
      )}
    </>
  )
}

interface PropsImagem {
  imagem: ImagemNaTela
  nome: string
  sozinha: boolean
  aoAbrir: () => void
  aoRecarregar?: () => void
}

function Imagem({ imagem, nome, sozinha, aoAbrir, aoRecarregar }: PropsImagem) {
  /** O endereço que não abriu. Um novo é tentado de novo. */
  const [falhou, setFalhou] = useState<string | null>(null)
  const lugar = sozinha ? medir(imagem) : undefined
  if (!imagem.previa || falhou === imagem.previa) {
    return (
      <div className="sem-imagem" style={lugar}>
        <ImageOff aria-hidden size={24} />
        <span>{t('A imagem não abriu.')}</span>
        {aoRecarregar && (
          <button
            type="button"
            onClick={() => {
              setFalhou(null)
              aoRecarregar()
            }}
          >
            {t('Tentar de novo')}
          </button>
        )}
      </div>
    )
  }
  return (
    <button type="button" style={lugar} aria-label={t('Abrir: {nome}', { nome })} onClick={aoAbrir}>
      <img src={imagem.previa} alt="" loading="lazy" draggable={false} onError={() => setFalhou(imagem.previa)} />
    </button>
  )
}

function Gif({ gif }: { gif: GifNaTela }) {
  const [falhou, setFalhou] = useState(false)
  if (falhou) return <p className="gif-perdido">GIF{gif.descricao && `: ${gif.descricao}`} {t('(não abriu)')}</p>
  return <img className="gif" src={gif.endereco} alt={t('GIF: {descricao}', { descricao: gif.descricao || t('sem descrição') })} style={medir(gif)} loading="lazy" draggable={false} onError={() => setFalhou(true)} />
}

/** As imagens de uma mensagem, bem pequenas, para uma lista. */
export function Miniaturas({ mensagem: { imagens = [], gif } }: { mensagem: Pick<MensagemNaTela, 'imagens' | 'gif'> }) {
  if (imagens.length === 0 && !gif) return null
  return (
    <span className="miniaturas">
      {imagens.map(({ id, previa }) => (previa ? <img key={id} src={previa} alt={t('Imagem')} loading="lazy" /> : <span key={id}>{t('Imagem')}</span>))}
      {gif && <img src={gif.endereco} alt={t('GIF: {descricao}', { descricao: gif.descricao })} loading="lazy" />}
    </span>
  )
}

/** As imagens escolhidas que ainda não foram. */
export function ImagensEscolhidas({ imagens, aoTirar }: { imagens: ImagemPronta[]; aoTirar: (id: string) => void }) {
  return (
    <ul className="escolhidas" aria-label={t('Imagens para enviar')}>
      {imagens.map(({ tela }, i) => (
        <li key={tela.id}>
          <img src={tela.previa!} alt={t('Imagem {i}', { i: i + 1 })} />
          <button type="button" className="icone" aria-label={t('Tirar a imagem {i}', { i: i + 1 })} title={t('Tirar')} onClick={() => aoTirar(tela.id)}>
            <X aria-hidden size={16} />
          </button>
        </li>
      ))}
    </ul>
  )
}
