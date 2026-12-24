import type { PessoaNaVoz, Sala } from '../../../compartilhado/api'
import type { Aviso } from './sons'

/** Quem sai da chamada também derruba a conexão. O som de queda espera a lista da sala dizer se foi isso. */
const ESPERA_DA_QUEDA_MS = 2_500
/** Quem entra de novo neste tempo está voltando. */
const VOLTA_MS = 5 * 60_000

/** O que importa da chamada para os sons. */
export interface Cena {
  situacao: 'parada' | 'entrando' | 'conectada' | 'voltando'
  sala: { onde: Sala } | null
  pessoas: Pick<PessoaNaVoz, 'id' | 'eu' | 'entrou'>[]
  caidas: ReadonlySet<string>
}

const dentro = ({ situacao }: Cena) => situacao === 'conectada' || situacao === 'voltando'
const nomeDa = ({ sala }: Cena) => JSON.stringify(sala?.onde)
const recente = (quando = -Infinity) => Date.now() - quando < VOLTA_MS

/** Escolhe o som de cada mudança da chamada: quem entrou, saiu, caiu ou voltou, inclusive a própria pessoa. */
export class AvisosDaChamada {
  private antes: Cena = { situacao: 'parada', sala: null, pessoas: [], caidas: new Set() }
  private espera: ReturnType<typeof setTimeout> | undefined
  /** De quem o som de queda já tocou. */
  private readonly caidas = new Set<string>()
  /** Quando cada pessoa saiu desta sala. */
  private readonly sairam = new Map<string, number>()
  private deixada: { sala: string; quando: number } | null = null

  constructor(private readonly tocar: (aviso: Aviso) => void) {}

  receber(agora: Cena): void {
    const { antes } = this
    this.antes = agora
    if (dentro(agora)) {
      if (dentro(antes)) this.conferirPessoas(antes, agora)
      else {
        const { deixada } = this
        this.tocar(deixada?.sala === nomeDa(agora) && recente(deixada.quando) ? 'voltou' : 'entrou')
      }
    } else if (dentro(antes)) {
      this.tocar('saiu')
      this.deixada = { sala: nomeDa(antes), quando: Date.now() }
      this.parar()
      this.caidas.clear()
      this.sairam.clear()
    }
  }

  parar(): void {
    clearTimeout(this.espera)
    this.espera = undefined
  }

  private conferirPessoas(antes: Cena, agora: Cena): void {
    // Logo depois de entrar, a lista ainda não chegou.
    if (antes.pessoas.length === 0) return
    const [eram, sao] = [antes, agora].map(({ pessoas }) => new Map(pessoas.filter((p) => !p.eu).map((p) => [p.id, p.entrou])))
    const sons = new Set<Aviso>()
    for (const [id, entrou] of sao!) {
      if (!eram!.has(id)) sons.add(recente(this.sairam.get(id)) ? 'voltou' : 'entrou')
      // Quem abre o Kymera de novo no meio da chamada tem outra entrada.
      else if (eram!.get(id) !== entrou) sons.add('voltou')
      else if (this.caidas.has(id) && !agora.caidas.has(id)) sons.add('voltou')
      else continue
      this.caidas.delete(id)
    }
    for (const id of eram!.keys()) {
      if (sao!.has(id)) continue
      sons.add('saiu')
      this.sairam.set(id, Date.now())
      this.caidas.delete(id)
    }
    // Um som por vez, mesmo que muita gente mude junto.
    const [som] = sons
    if (som) this.tocar(som)
    if ([...agora.caidas].some((id) => !this.caidas.has(id))) this.espera ??= setTimeout(() => this.conferirQuedas(), ESPERA_DA_QUEDA_MS)
  }

  private conferirQuedas(): void {
    this.espera = undefined
    const { pessoas, caidas } = this.antes
    const novas = pessoas.filter(({ id }) => caidas.has(id) && !this.caidas.has(id))
    for (const { id } of novas) this.caidas.add(id)
    if (novas.length > 0) this.tocar('caiu')
  }
}
