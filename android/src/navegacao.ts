import { App as Aplicativo } from '@capacitor/app'
import type { LugarNoServidor } from '@app/renderer/src/componentes/Servidores'
import type { JogoDeFora } from '@app/renderer/src/componentes/jogo/ForaDaBiblioteca'
import { useCallback, useEffect, useState } from 'react'

export type Tela = 'inicio' | 'biblioteca' | 'conquistas' | 'servidores' | 'amigos' | 'perfil'

export type CategoriaDoCelular = 'conta' | 'privacidade' | 'bloqueios' | 'atividade' | 'notificacoes' | 'aparencia' | 'voz' | 'idioma' | 'sobre'

export interface Lugar {
  tela: Tela
  /** Página aberta por cima da tela: um jogo, uma conversa, o perfil de um amigo, um servidor, os saves, as configurações, a administração, as partidas ou os jogos em comum. */
  aberto:
    | { tipo: 'jogo'; id: string }
    /** Um jogo da loja da Steam. */
    | ({ tipo: 'jogo-de-fora' } & JogoDeFora)
    /** Sem `categoria`, mostra a lista delas. */
    | { tipo: 'configuracoes'; categoria?: CategoriaDoCelular }
    | { tipo: 'saves' }
    | { tipo: 'administracao' }
    | { tipo: 'partidas' }
    | { tipo: 'comuns' }
    | { tipo: 'conversa'; amigo: string }
    /** `antes` é a conversa de onde ele foi aberto, para o gesto de voltar. */
    | { tipo: 'perfil-do-amigo'; amigo: string; antes: Lugar['aberto'] }
    /** Sem `canal`, mostra os canais do servidor. */
    | { tipo: 'servidor'; id: string; canal?: LugarNoServidor }
    | null
}

const INICIO: Lugar = { tela: 'inicio', aberto: null }

/**
 * O gesto de voltar sai da tela cheia, fecha o mini perfil, o diálogo ou o painel por cima, depois a página aberta,
 * depois leva ao início e, no início, sai do aplicativo sem fechá-lo.
 */
export function useNavegacao() {
  const [lugar, setLugar] = useState<Lugar>(INICIO)

  const voltar = useCallback(() => {
    if (document.fullscreenElement) return void document.exitFullscreen()
    // O mini perfil fica por cima de tudo e fecha com esta tecla.
    if (document.querySelector('.mini-perfil')) return void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    const dialogo = [...document.querySelectorAll('dialog[open]')].at(-1)
    if (dialogo) return void dialogo.dispatchEvent(new Event('cancel', { cancelable: true }))
    // O chat da sala vem depois do botão do modo teatro e fecha antes dele.
    const painel = [...document.querySelectorAll<HTMLElement>('[data-volta]')].at(-1)
    if (painel) return painel.click()
    setLugar((atual) => {
      if (atual.aberto?.tipo === 'servidor' && atual.aberto.canal !== undefined) {
        return { ...atual, aberto: { tipo: 'servidor', id: atual.aberto.id } }
      }
      if (atual.aberto?.tipo === 'administracao' || (atual.aberto?.tipo === 'configuracoes' && atual.aberto.categoria)) return { ...atual, aberto: { tipo: 'configuracoes' } }
      if (atual.aberto?.tipo === 'perfil-do-amigo') return { ...atual, aberto: atual.aberto.antes }
      if (atual.aberto) return { ...atual, aberto: null }
      // As conquistas abrem pelo perfil.
      if (atual.tela === 'conquistas') return { tela: 'perfil', aberto: null }
      if (atual.tela !== 'inicio') return INICIO
      void Aplicativo.minimizeApp().catch(() => {})
      return atual
    })
  }, [])

  useEffect(() => {
    const ouvinte = Aplicativo.addListener('backButton', voltar)
    // No DeX e no Fold com teclado, Esc também volta.
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) voltar()
    }
    window.addEventListener('keydown', tecla)
    return () => {
      void ouvinte.then((o) => o.remove())
      window.removeEventListener('keydown', tecla)
    }
  }, [voltar])

  return {
    lugar,
    voltar,
    irPara: (tela: Tela) => setLugar({ tela, aberto: null }),
    abrirJogo: useCallback((id: string) => setLugar((l) => ({ ...l, aberto: { tipo: 'jogo', id } })), []),
    abrirJogoDeFora: useCallback(
      ({ appId, nome }: JogoDeFora) => setLugar((l) => ({ ...l, aberto: { tipo: 'jogo-de-fora', appId, nome } })),
      []
    ),
    abrirConversa: useCallback(
      (amigo: string) => setLugar({ tela: 'amigos', aberto: { tipo: 'conversa', amigo } }),
      []
    ),
    abrirPerfilDoAmigo: useCallback(
      (amigo: string) =>
        setLugar((l) => ({ ...l, aberto: { tipo: 'perfil-do-amigo', amigo, antes: l.aberto?.tipo === 'conversa' ? l.aberto : null } })),
      []
    ),
    abrirServidor: useCallback(
      (id: string, canal?: LugarNoServidor) => setLugar({ tela: 'servidores', aberto: { tipo: 'servidor', id, canal } }),
      []
    ),
    abrirConfiguracoes: (categoria?: CategoriaDoCelular) => setLugar((l) => ({ ...l, aberto: { tipo: 'configuracoes', categoria } })),
    abrirAdministracao: () => setLugar((l) => ({ ...l, aberto: { tipo: 'administracao' } })),
    abrirPartidas: () => setLugar((l) => ({ ...l, aberto: { tipo: 'partidas' } })),
    abrirComuns: () => setLugar((l) => ({ ...l, aberto: { tipo: 'comuns' } })),
    abrirSaves: () => setLugar((l) => ({ ...l, aberto: { tipo: 'saves' } }))
  }
}
