import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const LIGACAO = { usuario: '00003EMFWR7XB8SDPEHB3K56ZQ', chave: 'chave-secreta-da-ana' }
const criar = (segredo: string) => criarServidor({ chaveSteam: 'x', segredo, enderecoPublico: 'https://k.e/api', banco })
const app = criar(SEGREDO)

const pessoas: Record<string, string> = {}

async function pedir(metodo: string, quem = 'ana', corpo?: unknown, servidor = app) {
  const segredo = servidor === app ? SEGREDO : `${SEGREDO}-novo`
  const resposta = await servidor.request('/kymera/eu/retro', {
    method: metodo,
    headers: { Authorization: `Bearer ${new Selo(segredo).criar('sessao', { pessoa: pessoas[quem]! }, 60)}` },
    ...(corpo !== undefined && { body: JSON.stringify(corpo) })
  })
  return { status: resposta.status, corpo: (await resposta.json()) as any }
}

before(() => montarBanco())
after(() => pg.close())
beforeEach(async () => {
  await limparBanco()
  for (const [quem, provedor] of [['ana', 'google'], ['bia', 'email']] as const) {
    pessoas[quem] = await banco('entrar', {
      p_provedor: provedor, p_sujeito: quem, p_rotulo: null, p_nome: quem, p_avatar: null, p_codigo: quem.padEnd(8, 'A').toUpperCase()
    })
  }
})

describe('RetroAchievements', () => {
  it('devolve a ligação só à própria conta e a guarda cifrada', async () => {
    assert.deepEqual((await pedir('GET')).corpo, { ligacao: null })
    assert.equal((await pedir('PUT', 'ana', LIGACAO)).status, 200)
    assert.deepEqual((await pedir('GET')).corpo, { ligacao: LIGACAO })
    assert.deepEqual((await pedir('GET', 'bia')).corpo, { ligacao: null })
    const cifrada = await banco('ver_retro', { p_eu: pessoas.ana })
    assert.ok(!Buffer.from(cifrada, 'base64url').includes(LIGACAO.chave))
  })

  it('troca a ligação e a desliga', async () => {
    await pedir('PUT', 'ana', LIGACAO)
    await pedir('PUT', 'ana', { ...LIGACAO, chave: 'outra' })
    assert.equal((await pedir('GET')).corpo.ligacao.chave, 'outra')
    assert.equal((await pedir('DELETE')).status, 200)
    assert.deepEqual((await pedir('GET')).corpo, { ligacao: null })
  })

  it('recusa o que não parece uma conta e quem não entrou', async () => {
    for (const ruim of [null, {}, { ...LIGACAO, chave: '' }, { ...LIGACAO, usuario: 'a b' }, { ...LIGACAO, chave: 'x'.repeat(129) }]) {
      assert.equal((await pedir('PUT', 'ana', ruim)).status, 400)
    }
    assert.equal((await app.request('/kymera/eu/retro')).status, 401)
  })

  it('não diz que está desligada quando o segredo do servidor mudou', async () => {
    await pedir('PUT', 'ana', LIGACAO)
    assert.equal((await pedir('GET', 'ana', undefined, criar(`${SEGREDO}-novo`))).status, 409)
  })

  it('vem junto ao juntar contas e some com a conta', async () => {
    await pedir('PUT', 'bia', LIGACAO)
    const juntou = await banco('ligar_login', { p_eu: pessoas.ana, p_provedor: 'email', p_sujeito: 'bia', p_rotulo: null, p_juntar: true })
    assert.equal(juntou, 'ligado')
    assert.deepEqual((await pedir('GET')).corpo, { ligacao: LIGACAO })
    await app.request('/kymera/eu', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${new Selo(SEGREDO).criar('sessao', { pessoa: pessoas.ana! }, 60)}` }
    })
    assert.equal(await banco('ver_retro', { p_eu: pessoas.ana }), null)
  })
})
