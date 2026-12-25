import type { ApiDaProtecao, DenunciaNaTela, DenunciaNova, PessoaNaTela, Resultado } from '../compartilhado/api'
import type { Resposta } from './conta'

interface Opcoes {
  pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  /** Troca o endereço da foto por um que a interface consiga abrir. */
  foto?(pessoa: string, avatar: string): string
  /** Um bloqueio mexe nos amigos, nas conversas e nos servidores, que precisam ser buscados de novo. */
  aoMudarBloqueios(): void
}

const parte = (valor: string) => encodeURIComponent(valor)
const semDados = (resposta: Resposta<unknown>): Resultado => (resposta.ok ? { ok: true } : resposta)

/** Bloqueios e denúncias, no computador e no celular. */
export class Protecao implements ApiDaProtecao {
  constructor(private readonly opcoes: Opcoes) {}

  async bloqueadas() {
    const resposta = await this.opcoes.pedir<{ bloqueios: PessoaNaTela[] }>('GET', '/bloqueios')
    if (!resposta.ok) return resposta
    const { foto } = this.opcoes
    const pessoas = resposta.dados.bloqueios.map((p) => ({ ...p, avatar: p.avatar && foto ? foto(p.id, p.avatar) : p.avatar }))
    return { ok: true as const, pessoas }
  }

  bloquear(pessoa: string) {
    return this.mudar('PUT', pessoa)
  }

  desbloquear(pessoa: string) {
    return this.mudar('DELETE', pessoa)
  }

  async denunciar({ tipo, alvo, motivo, texto }: DenunciaNova) {
    return semDados(await this.opcoes.pedir('POST', '/denuncias', { tipo, alvo, motivo, texto }))
  }

  async denuncias() {
    const resposta = await this.opcoes.pedir<{ denuncias: DenunciaNaTela[] }>('GET', '/denuncias')
    return resposta.ok ? { ok: true as const, denuncias: resposta.dados.denuncias } : resposta
  }

  async marcarVistas() {
    return semDados(await this.opcoes.pedir('PUT', '/denuncias/vistas'))
  }

  async contestar(denuncia: string, texto: string) {
    return semDados(await this.opcoes.pedir('POST', `/denuncias/${parte(denuncia)}/contestacao`, { texto }))
  }

  private async mudar(metodo: string, pessoa: string): Promise<Resultado> {
    const resposta = await this.opcoes.pedir(metodo, `/bloqueios/${parte(pessoa)}`)
    if (resposta.ok) this.opcoes.aoMudarBloqueios()
    return semDados(resposta)
  }
}
