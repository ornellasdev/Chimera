import type { ApiDosPerfis, ParteDoPerfil, PerfilNaTela, Resultado, ResumoDoPerfil } from '../compartilhado/api'
import type { Resposta } from './conta'
import { enderecoDoIcone } from './loja-steam'
import { enderecoDaImagem } from './retro'

interface Imagens {
  capa: string | null
  arte: string | null
}

interface Opcoes {
  pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  /** Endereços que a interface consegue abrir. */
  imagens(appId: string): Imagens | Promise<Imagens>
  icone(caminho: string): string | null
  /** O celular conhece menos jogos, então o servidor prefere o resumo do computador. */
  celular: boolean
}

/** Como o servidor entrega. Falta tudo o que o amigo esconde. */
interface PerfilDoServidor {
  fundo: string | null
  resumo:
    | (Omit<NonNullable<PerfilNaTela['resumo']>, 'jogados'> & { jogados?: { nome: string; appId: string | null; segundos?: number }[] })
    | null
}

const semDados = (resposta: Resposta<unknown>): Resultado => (resposta.ok ? { ok: true } : resposta)

/** O endereço do ícone de uma conquista de um amigo, ou `null` se o caminho não for de um. */
export function enderecoDoIconeDoPerfil(caminho: string): string | null {
  const daSteam = /^(\d{1,10})\/([\w-]{1,80}\.(?:jpg|png))$/.exec(caminho)
  if (daSteam) return enderecoDoIcone(daSteam[1]!, daSteam[2]!)
  return caminho.startsWith('Badge/') ? enderecoDaImagem(`/${caminho}`) : null
}

/** O perfil completo dos amigos, no computador e no celular. */
export class PerfisDosAmigos implements ApiDosPerfis {
  constructor(private readonly opcoes: Opcoes) {}

  async ver(amigo: string) {
    const { pedir, imagens, icone } = this.opcoes
    const resposta = await pedir<PerfilDoServidor>('GET', `/amigos/${encodeURIComponent(amigo)}/perfil`)
    if (!resposta.ok) return resposta
    const { fundo, resumo } = resposta.dados
    // Sem uma capa escolhida, vale o jogo mais jogado, como no perfil da própria pessoa.
    const { jogados, vitrine, ...resto } = resumo ?? {}
    const daCapa = fundo?.replace('steam:', '') ?? jogados?.[0]?.appId
    const perfil: PerfilNaTela = {
      capa: daCapa ? await imagens(daCapa) : null,
      resumo: resumo && {
        ...resto,
        ...(jogados && {
          jogados: await Promise.all(jogados.map(async ({ appId, ...jogo }) => ({ ...jogo, capa: appId && (await imagens(appId)).capa })))
        }),
        ...(vitrine && { vitrine: vitrine.map((c) => ({ ...c, icone: c.icone && icone(c.icone) })) })
      }
    }
    return { ok: true as const, perfil }
  }

  async publicar(resumo: ResumoDoPerfil) {
    return semDados(await this.opcoes.pedir('PUT', '/resumo', { resumo, celular: this.opcoes.celular }))
  }

  async verEscondidas() {
    const resposta = await this.opcoes.pedir<{ escondidas: ParteDoPerfil[] }>('GET', '/resumo')
    return resposta.ok ? { ok: true as const, escondidas: resposta.dados.escondidas } : resposta
  }

  async esconder(escondidas: ParteDoPerfil[]) {
    return semDados(await this.opcoes.pedir('PUT', '/resumo/escondidas', { escondidas }))
  }
}
