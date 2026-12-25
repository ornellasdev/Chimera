import { createContext, useContext, type MouseEvent, type PointerEvent } from 'react'
import type { AmigosNaTela, ContaNaTela, JogoNaTela, MembroNaTela, PessoaNaTela, SituacaoNaTela } from '../../compartilhado/api'
import type { Musica } from '../../compartilhado/musica'
import { t } from '../../compartilhado/idioma'

/** O que o mini perfil mostra de alguém. */
export interface ResumoDaPessoa {
  pessoa: PessoaNaTela
  /** Falta quando a pessoa não pode ver a situação. */
  estado?: SituacaoNaTela['estado']
  jogo: SituacaoNaTela['jogo']
  musica: Musica | null
  descricao: string
  /** Uma explicação do que não aparece, ou de quem não vê. */
  aviso: string | null
}

export interface Conhecidos {
  conta: ContaNaTela
  /** Jogo que a própria pessoa tem aberto. */
  jogo: SituacaoNaTela['jogo']
  amigos: AmigosNaTela | null
}

/** O jogo aberto na biblioteca. Um de emulador pode estar só no RetroAchievements. */
export function meuJogo(jogos: JogoNaTela[], retro: string | undefined): SituacaoNaTela['jogo'] {
  const aberto = jogos.find((j) => j.rodando)
  if (aberto) return { nome: aberto.nome, capa: aberto.capa }
  return retro ? { nome: retro, capa: null } : null
}

/** Junta o que já chegou ao aparelho. Música e descrição são só da própria pessoa e dos amigos. */
export function resumirPessoa(pessoa: PessoaNaTela, membro: MembroNaTela | undefined, { conta, jogo, amigos }: Conhecidos): ResumoDaPessoa {
  if (pessoa.id === (conta.id ?? 'eu')) {
    const modo = amigos?.modo
    return {
      pessoa: { ...pessoa, nome: conta.nome ?? pessoa.nome, avatar: conta.avatar, verificacao: conta.verificacao },
      estado: modo === 'invisivel' ? 'offline' : 'online',
      jogo,
      musica: amigos?.musica.tocando ?? null,
      descricao: conta.descricao,
      aviso:
        modo === 'invisivel'
          ? t('Você está invisível. Só você vê o jogo e a música.')
          : modo === 'sem-jogo' && jogo
            ? t('O jogo está escondido. Só você o vê aqui.')
            : null
    }
  }
  const amigo = amigos?.amigos.find((a) => a.id === pessoa.id)
  if (amigo) {
    const { estado, jogo, musica, descricao } = amigo
    return { pessoa: amigo, estado, jogo, musica, descricao, aviso: null }
  }
  const nada = { pessoa, jogo: null, musica: null, descricao: '' }
  if (membro?.bloqueada) return { ...nada, aviso: t('Bloqueado por você.') }
  return { ...nada, estado: membro?.estado, jogo: membro?.jogo ?? null, aviso: t('A música e a descrição só aparecem para amigos.') }
}

interface Controle {
  apontar(pessoa: PessoaNaTela, alvo: Element, membro?: MembroNaTela): void
  tocar(pessoa: PessoaNaTela, alvo: Element, membro?: MembroNaTela): void
  sair(): void
}

/** `null` onde o mini perfil não abre, como dentro dele mesmo e no overlay. */
export const ContextoDoMiniPerfil = createContext<Controle | null>(null)

/** Membros do servidor aberto, que contam a situação de quem não é amigo. */
export const ContextoDosMembros = createContext<MembroNaTela[] | null>(null)

/** O que uma foto ou um nome precisa para abrir o mini perfil: o mouse em cima ou, na tela de toque, um toque. */
export function useGatilho(pessoa: PessoaNaTela | null | undefined) {
  const controle = useContext(ContextoDoMiniPerfil)
  const membros = useContext(ContextoDosMembros)
  if (!controle || !pessoa?.id) return undefined
  const membro = () => membros?.find((m) => m.id === pessoa.id)
  return {
    onPointerEnter: (e: PointerEvent<Element>) => {
      if (e.pointerType !== 'touch') controle.apontar(pessoa, e.currentTarget, membro())
    },
    onPointerLeave: controle.sair,
    onClick: (e: MouseEvent<Element>) => {
      // Dentro de um botão, o toque é dele.
      const toque = (e.nativeEvent as globalThis.PointerEvent).pointerType === 'touch'
      if (toque && !e.currentTarget.closest('button, a, label')) controle.tocar(pessoa, e.currentTarget, membro())
    }
  }
}
