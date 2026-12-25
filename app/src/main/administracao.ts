import type {
  ApiDaAdministracao,
  DenunciaAdministrada,
  DenunciaInteira,
  MembroAdministrado,
  NovaDecisao,
  PessoaAdministrada,
  Plano,
  ResultadoCom,
  Resultado,
  ResumoDaPlataforma,
  ServidorAdministrado,
  SeloDeServidor,
  Verificacao
} from '../compartilhado/api'
import type { Resposta } from './conta'

interface Opcoes {
  pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  /** Troca o endereço da foto por um que a interface consiga abrir. */
  foto?(pessoa: string, avatar: string): string
}

const parte = (valor: string) => encodeURIComponent(valor)
const SO_COM_SELO = '&selo=1'
const semDados = (resposta: Resposta<unknown>): Resultado => (resposta.ok ? { ok: true } : resposta)
const comDados = <T extends object>(resposta: Resposta<T>): ResultadoCom<T> =>
  resposta.ok ? { ok: true, ...resposta.dados } : resposta

/**
 * O que só quem administra o Kymera faz, no computador e no celular. Aqui não há nenhuma permissão: é o
 * servidor que confere o papel em cada pedido.
 */
export class Administracao implements ApiDaAdministracao {
  constructor(private readonly opcoes: Opcoes) {}

  async resumo() {
    return comDados(await this.opcoes.pedir<ResumoDaPlataforma>('GET', '/admin/resumo'))
  }

  async pessoas(busca: string, comSelo: boolean) {
    const caminho = `/admin/pessoas?busca=${parte(busca)}${comSelo ? SO_COM_SELO : ''}`
    return this.comFotos(comDados(await this.opcoes.pedir<{ total: number; pessoas: PessoaAdministrada[] }>('GET', caminho)), 'pessoas')
  }

  async assinar(pessoa: string, plano: Plano | null, dias: number | null) {
    return semDados(await this.opcoes.pedir('PUT', `/admin/pessoas/${parte(pessoa)}/assinatura`, { plano, dias }))
  }

  async verificar(pessoa: string, nome: string, verificacao: Verificacao | null) {
    return semDados(await this.opcoes.pedir('PUT', `/admin/pessoas/${parte(pessoa)}/selo`, { nome, verificacao }))
  }

  async suspender(pessoa: string, suspensa: boolean, motivo = '') {
    return semDados(await this.opcoes.pedir('PUT', `/admin/pessoas/${parte(pessoa)}/suspensao`, { suspensa, ...(motivo && { motivo }) }))
  }

  async apagarPessoa(pessoa: string) {
    return semDados(await this.opcoes.pedir('DELETE', `/admin/pessoas/${parte(pessoa)}`))
  }

  async servidores(busca: string, comSelo: boolean) {
    const caminho = `/admin/servidores?busca=${parte(busca)}${comSelo ? SO_COM_SELO : ''}`
    return comDados(await this.opcoes.pedir<{ total: number; servidores: ServidorAdministrado[] }>('GET', caminho))
  }

  async membros(servidor: string) {
    const caminho = `/admin/servidores/${parte(servidor)}/membros`
    return this.comFotos(comDados(await this.opcoes.pedir<{ membros: MembroAdministrado[] }>('GET', caminho)), 'membros')
  }

  async selarServidor(servidor: string, nome: string, selo: SeloDeServidor | null) {
    return semDados(await this.opcoes.pedir('PUT', `/admin/servidores/${parte(servidor)}/selo`, { nome, selo }))
  }

  async trocarDono(servidor: string, pessoa: string) {
    return semDados(await this.opcoes.pedir('PUT', `/admin/servidores/${parte(servidor)}/dono`, { pessoa }))
  }

  async removerMembro(servidor: string, pessoa: string) {
    return semDados(await this.opcoes.pedir('DELETE', `/admin/servidores/${parte(servidor)}/membros/${parte(pessoa)}`))
  }

  async apagarServidor(servidor: string) {
    return semDados(await this.opcoes.pedir('DELETE', `/admin/servidores/${parte(servidor)}`))
  }

  async denuncias(decididas: boolean) {
    const resposta = await this.opcoes.pedir<{ total: number; denuncias: DenunciaAdministrada[] }>('GET', `/admin/denuncias${decididas ? '?decididas=1' : ''}`)
    if (!resposta.ok) return resposta
    const { total, denuncias } = resposta.dados
    return { ok: true as const, total, denuncias: denuncias.map((d) => this.comRostos(d)) }
  }

  async denuncia(id: string) {
    const resposta = await this.opcoes.pedir<{ denuncia: DenunciaInteira }>('GET', `/admin/denuncias/${parte(id)}`)
    if (!resposta.ok) return resposta
    const { foto, ...denuncia } = resposta.dados.denuncia
    return { ok: true as const, denuncia: { ...this.comRostos(denuncia), foto: foto && `data:image/jpeg;base64,${foto}` } }
  }

  async decidir(id: string, decisao: NovaDecisao) {
    return semDados(await this.opcoes.pedir('PUT', `/admin/denuncias/${parte(id)}/decisao`, decisao))
  }

  private comRostos<D extends Pick<DenunciaAdministrada, 'de' | 'acusada'>>(denuncia: D): D {
    const { foto } = this.opcoes
    if (!foto) return denuncia
    const rosto = <P extends { id: string; avatar: string | null }>(p: P | null) => p && { ...p, avatar: p.avatar && foto(p.id, p.avatar) }
    return { ...denuncia, de: rosto(denuncia.de), acusada: rosto(denuncia.acusada) }
  }

  private comFotos<C extends string, P extends { id: string; avatar: string | null }, T extends Record<C, P[]>>(
    resultado: ResultadoCom<T>,
    campo: C
  ): ResultadoCom<T> {
    const { foto } = this.opcoes
    if (!resultado.ok || !foto) return resultado
    const lista = resultado[campo].map((p) => ({ ...p, avatar: p.avatar && foto(p.id, p.avatar) }))
    return { ...resultado, [campo]: lista }
  }
}
