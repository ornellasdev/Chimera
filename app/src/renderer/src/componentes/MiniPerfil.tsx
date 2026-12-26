import { Gamepad2, Smartphone } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { AmigosNaTela, ContaNaTela, JogoNaTela, MembroNaTela, PessoaNaTela } from '../../../compartilhado/api'
import { ContextoDoMiniPerfil, meuJogo, resumirPessoa, useGatilho, type ResumoDaPessoa } from '../miniPerfil'
import { useRetro } from '../useRetro'
import { CapaPequena, ESTADOS, Foto } from './ListaAmigos'
import { MusicaDoSpotify } from './MusicaDoSpotify'
import { NomeDaPessoa } from './Verificado'
import { t } from '../../../compartilhado/idioma'

/** Passar o mouse sem parar não abre nada. */
const ABRIR_MS = 350
/** Tempo para levar o mouse até o quadro e clicar na música. */
const FECHAR_MS = 300
/** Distância entre o quadro, o que o abriu e a borda da janela. */
const MARGEM = 8

interface Aberto {
  pessoa: PessoaNaTela
  membro?: MembroNaTela
  alvo: Element
}

interface Props {
  conta: ContaNaTela
  jogos: JogoNaTela[]
  amigos: AmigosNaTela | null
  children: ReactNode
}

/** Um quadro só para o aplicativo inteiro, que as fotos e os nomes abrem. */
export function ProvedorDoMiniPerfil({ conta, jogos, amigos, children }: Props) {
  const [aberto, setAberto] = useState<Aberto | null>(null)
  const atual = useRef<Aberto | null>(null)
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined)
  const retro = useRetro()

  const mudar = useCallback((novo: Aberto | null) => {
    clearTimeout(espera.current)
    atual.current = novo
    setAberto(novo)
  }, [])
  const fechar = useCallback(() => mudar(null), [mudar])
  const ficar = useCallback(() => clearTimeout(espera.current), [])
  const controle = useMemo(
    () => ({
      apontar(pessoa: PessoaNaTela, alvo: Element, membro?: MembroNaTela) {
        clearTimeout(espera.current)
        // Da foto para o nome da mesma pessoa, o quadro fica onde está.
        if (atual.current?.pessoa.id === pessoa.id && atual.current.alvo.isConnected) return
        espera.current = setTimeout(() => alvo.isConnected && mudar({ pessoa, alvo, membro }), ABRIR_MS)
      },
      tocar: (pessoa: PessoaNaTela, alvo: Element, membro?: MembroNaTela) => mudar({ pessoa, alvo, membro }),
      sair() {
        clearTimeout(espera.current)
        if (atual.current) espera.current = setTimeout(fechar, FECHAR_MS)
      }
    }),
    [mudar, fechar]
  )

  useEffect(() => {
    // Um clique também cancela o quadro que ainda ia abrir.
    const clique = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.('.mini-perfil')) fechar()
    }
    window.addEventListener('pointerdown', clique, true)
    window.addEventListener('blur', fechar)
    return () => {
      clearTimeout(espera.current)
      window.removeEventListener('pointerdown', clique, true)
      window.removeEventListener('blur', fechar)
    }
  }, [fechar])

  return (
    <ContextoDoMiniPerfil value={controle}>
      {children}
      {aberto && (
        <Quadro
          key={aberto.pessoa.id}
          alvo={aberto.alvo}
          resumo={resumirPessoa(aberto.pessoa, aberto.membro, { conta, amigos, jogo: meuJogo(jogos, retro?.jogando?.nome) })}
          aoEntrar={ficar}
          aoSair={controle.sair}
          aoFechar={fechar}
        />
      )}
    </ContextoDoMiniPerfil>
  )
}

interface PropsDoQuadro {
  alvo: Element
  resumo: ResumoDaPessoa
  aoEntrar: () => void
  aoSair: () => void
  aoFechar: () => void
}

function Quadro({ alvo, resumo, aoEntrar, aoSair, aoFechar }: PropsDoQuadro) {
  const { pessoa, estado, jogo, musica, descricao, aviso } = resumo
  const quadro = useRef<HTMLDivElement>(null)

  // A cada mudança, porque a música ou o jogo que chega muda a altura.
  useLayoutEffect(() => {
    if (!alvo.isConnected) return aoFechar()
    const caixa = quadro.current!
    if (!caixa.matches(':popover-open')) caixa.showPopover()
    const { x, y } = lugarDoQuadro(alvo, caixa.offsetWidth, caixa.offsetHeight)
    caixa.style.left = `${x}px`
    caixa.style.top = `${y}px`
  })

  useEffect(() => {
    const rolagem = (e: Event) => {
      if (!quadro.current?.contains(e.target as Node)) aoFechar()
    }
    const movimento = () => {
      if (!alvo.isConnected) aoFechar()
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // A tecla fecha só o quadro, e não a página ou o diálogo embaixo dele.
      e.preventDefault()
      e.stopImmediatePropagation()
      aoFechar()
    }
    window.addEventListener('scroll', rolagem, true)
    window.addEventListener('resize', aoFechar)
    window.addEventListener('pointermove', movimento)
    window.addEventListener('keydown', tecla, true)
    return () => {
      window.removeEventListener('scroll', rolagem, true)
      window.removeEventListener('resize', aoFechar)
      window.removeEventListener('pointermove', movimento)
      window.removeEventListener('keydown', tecla, true)
    }
  }, [alvo, aoFechar])

  return createPortal(
    <ContextoDoMiniPerfil value={null}>
      <div
        ref={quadro}
        popover="manual"
        className="mini-perfil"
        role="group"
        aria-label={t('Mini perfil de {nome}', { nome: pessoa.nome })}
        onPointerEnter={aoEntrar}
        onPointerLeave={(e) => e.pointerType !== 'touch' && aoSair()}
      >
        <header>
          <Foto key={pessoa.avatar} pessoa={pessoa} estado={estado} />
          <div>
            <strong>
              <NomeDaPessoa pessoa={pessoa} />
            </strong>
            {estado && <p>{ESTADOS[estado]}</p>}
          </div>
        </header>
        {jogo && (
          <Parte titulo={jogo.noCelular ? t('Jogando agora no celular') : t('Jogando agora')}>
            <p className="jogo-do-mini-perfil">
              {jogo.capa ? <CapaPequena key={jogo.capa} endereco={jogo.capa} /> : <Icone noCelular={jogo.noCelular} />}
              <strong>{jogo.nome}</strong>
            </p>
          </Parte>
        )}
        {musica && (
          <Parte titulo={t('Escutando no Spotify')}>
            <MusicaDoSpotify musica={musica} forma="inteira" />
          </Parte>
        )}
        {descricao && (
          <Parte titulo="Bio">
            <p className="descricao">{descricao}</p>
          </Parte>
        )}
        {aviso && <p className="aviso-do-mini-perfil">{aviso}</p>}
      </div>
    </ContextoDoMiniPerfil>,
    // Fora de um diálogo aberto, o quadro não receberia o mouse.
    alvo.closest('dialog') ?? document.fullscreenElement ?? document.body
  )
}

/** Uma parte do quadro, com uma linha em cima e o nome do que ela mostra. */
const Parte = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section>
    <h3>{titulo}</h3>
    {children}
  </section>
)

const Icone = ({ noCelular }: { noCelular?: boolean }) =>
  noCelular ? <Smartphone aria-hidden size={24} /> : <Gamepad2 aria-hidden size={24} />

/**
 * Ao lado de uma coluna, para não cobrir os botões dela. No resto da tela, em cima do que o abriu, para a mensagem
 * continuar à vista, ou embaixo se não couber.
 */
function lugarDoQuadro(alvo: Element, largura: number, altura: number): { x: number; y: number } {
  const caber = (valor: number, tamanho: number, total: number) => Math.max(MARGEM, Math.min(valor, total - tamanho - MARGEM))
  // Um contorno sem caixa própria tem o tamanho do que está dentro.
  const medida = alvo.getBoundingClientRect()
  const caixa = medida.width > 0 ? medida : (alvo.firstElementChild ?? alvo).getBoundingClientRect()
  const coluna = alvo.closest('aside, nav')?.getBoundingClientRect()
  if (coluna) {
    const y = caber(caixa.top, altura, innerHeight)
    if (coluna.right + MARGEM + largura + MARGEM <= innerWidth) return { x: coluna.right + MARGEM, y }
    if (coluna.left - MARGEM - largura >= MARGEM) return { x: coluna.left - MARGEM - largura, y }
  }
  const x = caber(caixa.left, largura, innerWidth)
  const emCima = caixa.top - MARGEM - altura
  return { x, y: emCima >= MARGEM ? emCima : caber(caixa.bottom + MARGEM, altura, innerHeight) }
}

/** Para uma foto ou um nome que não usam `Foto` nem `NomeDaPessoa`. */
export function ComMiniPerfil({ pessoa, contorno, children }: { pessoa: PessoaNaTela | null; contorno?: boolean; children: ReactNode }) {
  return (
    <span className={contorno ? 'contorno-do-mini-perfil' : undefined} {...useGatilho(pessoa)}>
      {children}
    </span>
  )
}
