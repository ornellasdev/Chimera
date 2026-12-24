import { criarBanco } from './banco.ts'
import { criarCampainha } from './conversas.ts'
import { criarDespertador } from './despertador.ts'
import { criarEstudio, lerChavesDoEstudio } from './estudio.ts'
import { criarCarteiro } from './email.ts'
import { criarEpic, criarGoogle, type Chaves } from './provedores.ts'
import { criarServidor } from './servidor.ts'

const variavel = (nome: string): string => {
  const valor = Deno.env.get(nome)
  if (!valor) throw new Error(`Falta ${nome}.`)
  return valor
}

/** Chaves de um provedor de login, ou `null` enquanto faltar alguma. */
function chaves(nome: string): Chaves | null {
  const id = Deno.env.get(`${nome}_CLIENT_ID`)
  const segredo = Deno.env.get(`${nome}_CLIENT_SECRET`)
  return id && segredo ? { id, segredo } : null
}
const google = chaves('GOOGLE')
const epic = chaves('EPIC')
const chaveEmail = Deno.env.get('RESEND_KEY')

/** Chave que o próprio Supabase cria e guarda. Trocá-la no painel desconecta todo mundo. */
const { default: segredo } = JSON.parse(variavel('SUPABASE_SECRET_KEYS')) as Record<string, string>

/** Chave feita para ficar nos aplicativos: sozinha, não lê nada do banco. */
const { default: chavePublica } = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}') as Record<string, string>

const chavesDoEstudio = lerChavesDoEstudio((nome) => Deno.env.get(nome))

const app = criarServidor({
  chaveSteam: Deno.env.get('STEAM_KEY') ?? '',
  segredo: segredo ?? '',
  enderecoPublico: Deno.env.get('ENDERECO_PUBLICO') || 'https://kymera.ornsoft.com.br/api',
  banco: criarBanco(variavel('SUPABASE_URL'), segredo ?? ''),
  provedores: {
    ...(google && { google: criarGoogle(google) }),
    ...(epic && { epic: criarEpic({ ...epic, implantacao: Deno.env.get('EPIC_DEPLOYMENT_ID') }) })
  },
  carteiro: chaveEmail
    ? criarCarteiro(chaveEmail, Deno.env.get('EMAIL_REMETENTE') || 'Kymera <entrar@kymera.ornsoft.com.br>')
    : null,
  campainha: chavePublica
    ? criarCampainha({ endereco: variavel('SUPABASE_URL'), chave: chavePublica, segredo: segredo ?? '' })
    : null,
  // A conta de serviço é secreta. O outro é o google-services.json, que vai dentro de qualquer aplicativo.
  despertador: criarDespertador(Deno.env.get('FIREBASE_ACCOUNT'), Deno.env.get('FIREBASE_APP')),
  estudio: chavesDoEstudio && criarEstudio(chavesDoEstudio)
})

Deno.serve((pedido) => app.fetch(pedido))
