import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import { criarGoogleDrive } from '../supabase/functions/kymera/drive.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const VOLTA = 'https://kymera.exemplo/api/entrar/volta'
const VERIFICADOR = 'v'.repeat(43)
const DESAFIO = createHash('sha256').update(VERIFICADOR).digest('base64url')
const ESCOPO = 'https://www.googleapis.com/auth/drive.file'

let escopos = ESCOPO
let revogado = false
let foraDoAr = false

/** Google de mentira. */
const buscar = (async (entrada: string | URL, opcoes?: RequestInit) => {
  assert.equal(String(entrada), 'https://oauth2.googleapis.com/token')
  if (foraDoAr) return new Response('fora', { status: 503 })
  const corpo = opcoes?.body as URLSearchParams
  assert.equal(corpo.get('client_secret'), 'segredo-google')
  if (corpo.get('grant_type') === 'refresh_token') {
    if (revogado || corpo.get('refresh_token') !== 'renovacao-do-google') {
      return Response.json({ error: 'invalid_grant' }, { status: 400 })
    }
    return Response.json({ access_token: 'acesso-2', expires_in: 3599 })
  }
  assert.equal(corpo.get('redirect_uri'), VOLTA)
  if (corpo.get('code') !== 'certo') return Response.json({ error: 'invalid_grant' }, { status: 400 })
  return Response.json({ access_token: 'acesso-1', expires_in: 3599, refresh_token: 'renovacao-do-google', scope: escopos })
}) as typeof fetch

const app = criarServidor({
  chaveSteam: 'x',
  segredo: SEGREDO,
  enderecoPublico: 'https://kymera.exemplo/api',
  banco,
  drive: criarGoogleDrive({ id: 'app-google', segredo: 'segredo-google' }, buscar)
})

let ana = ''
let bia = ''

async function pedir(caminho: string, corpo: unknown, token = ana) {
  const resposta = await app.request(`/kymera${caminho}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(corpo)
  })
  return { status: resposta.status, corpo: (await resposta.json()) as any }
}

/** Passa pelo Google e devolve para onde o servidor mandou o navegador. */
async function irAoGoogle(resposta: Record<string, string> = { code: 'certo' }, retorno = 'porta=50000') {
  const ida = await app.request(`/kymera/drive/ligar?${retorno}&desafio=${DESAFIO}`)
  assert.equal(ida.status, 302)
  const google = new URL(ida.headers.get('Location')!)
  const volta = await app.request(
    `/kymera/entrar/volta?${new URLSearchParams({ state: google.searchParams.get('state')!, ...resposta })}`
  )
  return { google, local: new URL(volta.headers.get('Location')!) }
}
const ligar = async (codigo?: string) => {
  const { local } = await irAoGoogle(codigo ? { code: codigo } : undefined)
  return pedir('/eu/drive', { codigo: local.searchParams.get('codigo'), verificador: VERIFICADOR })
}

before(() => montarBanco())
after(() => pg.close())
beforeEach(async () => {
  await limparBanco()
  escopos = ESCOPO
  revogado = foraDoAr = false
  const criarSessao = async (sujeito: string, codigo: string) => {
    const pessoa = await banco('entrar', {
      p_provedor: 'google', p_sujeito: sujeito, p_rotulo: null, p_nome: sujeito, p_avatar: null, p_codigo: codigo
    })
    return new Selo(SEGREDO).criar('sessao', { pessoa }, 60)
  }
  ana = await criarSessao('ana', 'AAAAAAAA')
  bia = await criarSessao('bia', 'BBBBBBBB')
})

describe('Google Drive', () => {
  it('pede só os arquivos do Kymera e devolve uma renovação cifrada', async () => {
    const { google, local } = await irAoGoogle()
    assert.equal(google.searchParams.get('scope'), ESCOPO)
    assert.equal(google.searchParams.get('access_type'), 'offline')
    assert.equal(google.searchParams.get('redirect_uri'), VOLTA)
    assert.equal(local.origin, 'http://127.0.0.1:50000')

    const { status, corpo } = await ligar()
    assert.equal(status, 200)
    assert.equal(corpo.acesso, 'acesso-1')
    assert.ok(!Buffer.from(corpo.renovacao, 'base64url').includes('renovacao-do-google'))
    assert.deepEqual((await pedir('/eu/drive/renovar', { renovacao: corpo.renovacao })).corpo, {
      acesso: 'acesso-2',
      segundos: 3599
    })
  })

  it('volta para o celular pelo endereço dele', async () => {
    const { local } = await irAoGoogle(undefined, 'app=android')
    assert.equal(local.protocol, 'br.com.ornsoft.kymera:')
  })

  it('não abre a renovação para outra conta nem depois de alterada', async () => {
    const { renovacao } = (await ligar()).corpo
    assert.equal((await pedir('/eu/drive/renovar', { renovacao }, bia)).status, 409)
    for (const ruim of [renovacao.slice(0, -2), '', 'x', undefined]) {
      assert.equal((await pedir('/eu/drive/renovar', { renovacao: ruim })).status, 409)
    }
  })

  it('diz para ligar de novo quando a pessoa tirou a permissão, mas não quando o Google caiu', async (t) => {
    const { renovacao } = (await ligar()).corpo
    revogado = true
    assert.equal((await pedir('/eu/drive/renovar', { renovacao })).status, 409)
    foraDoAr = true
    t.mock.method(console, 'error', () => {})
    assert.equal((await pedir('/eu/drive/renovar', { renovacao })).status, 502)
  })

  it('recusa sem a permissão marcada, sem o verificador e com código vencido', async () => {
    assert.equal((await ligar('errado')).status, 400)
    escopos = 'openid'
    assert.match((await ligar()).corpo.erro, /marque a opção/)
    const { local } = await irAoGoogle()
    const codigo = local.searchParams.get('codigo')
    assert.equal((await pedir('/eu/drive', { codigo, verificador: 'x' })).status, 400)
    // A permissão do Drive não serve como login.
    assert.equal((await pedir('/sessao', { codigo, verificador: VERIFICADOR })).status, 400)
    assert.equal((await irAoGoogle({ error: 'access_denied' })).local.searchParams.get('erro'), 'cancelado')
  })

  it('não aparece sem as chaves do Google', async () => {
    const sem = criarServidor({ chaveSteam: 'x', segredo: SEGREDO, enderecoPublico: 'https://k.e/api', banco })
    assert.equal((await sem.request(`/kymera/drive/ligar?porta=50000&desafio=${DESAFIO}`)).status, 400)
    assert.equal(((await (await sem.request('/kymera/entrar/opcoes')).json()) as any).drive, false)
    assert.equal(((await (await app.request('/kymera/entrar/opcoes')).json()) as any).drive, true)
  })
})
