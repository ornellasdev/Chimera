import { registerPlugin } from '@capacitor/core'

/** O que só o Android faz. A parte nativa está em `nativo/`, em `CelularPlugin.java`. */
export interface Celular {
  /** A sessão fica cifrada com uma chave do Android Keystore. */
  lerSessao(): Promise<{ sessao: string | null }>
  gravarSessao(dados: { sessao: string }): Promise<void>
  apagarSessao(): Promise<void>
  /** Abre no aplicativo dono do endereço, ou no navegador. */
  abrirFora(dados: { endereco: string }): Promise<void>
}

const CHAVE_DE_TESTE = 'sessao-de-teste'

export const celular = registerPlugin<Celular>('Celular', {
  // Só nos testes de tela, com uma sessão de mentira.
  web: () => ({
    lerSessao: async () => ({ sessao: localStorage.getItem(CHAVE_DE_TESTE) }),
    gravarSessao: async ({ sessao }: { sessao: string }) => localStorage.setItem(CHAVE_DE_TESTE, sessao),
    apagarSessao: async () => localStorage.removeItem(CHAVE_DE_TESTE),
    abrirFora: async ({ endereco }: { endereco: string }) => void window.open(endereco)
  })
})
