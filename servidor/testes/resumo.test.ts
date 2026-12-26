import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const app = criarServidor({ chaveSteam: 'x', segredo: SEGREDO, enderecoPublico: 'https://k.e/api', banco })
const RESUMO = {
  nivel: { numero: 12, feito: 40, meta: 188 },
  horas: 321,
  jogos: 87,
  conquistas: { feitas: 540, platinas: 3 },
  jogados: [
    { nome: 'Farol', appId: '100', segundos: 7200 },
    { nome: 'Vila', appId: null, segundos: 3600 }
  ],
  vitrine: [
    { nome: 'Luz acesa', jogo: 'Farol', icone: '100/abc.jpg', raridade: 1.5 },
    { nome: 'Fim', jogo: 'Sonic', icone: 'Badge/123.png', raridade: null }
  ]
}

const pessoas: Record<string, string> = {}

async function pedir(metodo: string, caminho: string, quem = 'ana', corpo?: unknown) {
  const resposta = await app.request(`/kymera/eu${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${new Selo(SEGREDO).criar('sessao', { pessoa: pessoas[quem]! }, 60)}` },
    ...(corpo !== undefined && { body: JSON.stringify(corpo) })
  })
  return { status: resposta.status, corpo: (await resposta.json()) as any }
}
const enviar = (resumo: unknown, celular = false, quem = 'ana') => pedir('PUT', '/resumo', quem, { resumo, celular })
const esconder = (...escondidas: string[]) => pedir('PUT', '/resumo/escondidas', 'ana', { escondidas })
const ver = (quem: string, de = 'ana') => pedir('GET', `/amigos/${pessoas[de]}/perfil`, quem)
const dono = async (sql: string) => {
  await pg.exec('reset role')
  await pg.exec(sql)
  await pg.exec('set role service_role')
}

before(() => montarBanco())
after(() => pg.close())
beforeEach(async () => {
  await limparBanco()
  for (const [quem, provedor] of [['ana', 'google'], ['bia', 'email'], ['caio', 'epic']] as const) {
    pessoas[quem] = await banco('entrar', {
      p_provedor: provedor, p_sujeito: quem, p_rotulo: null, p_nome: quem, p_avatar: null, p_codigo: quem.padEnd(8, 'A').toUpperCase()
    })
  }
  // A Bia é amiga da Ana. O Caio só pediu.
  await dono(`insert into public.amizades (de, para, aceita_em) values ('${pessoas.bia}', '${pessoas.ana}', now()), ('${pessoas.caio}', '${pessoas.ana}', null)`)
})

describe('Perfil dos amigos', () => {
  it('mostra tudo só a amigos aceitos', async () => {
    assert.deepEqual((await ver('bia')).corpo, { fundo: null, resumo: null })
    assert.equal((await enviar(RESUMO)).status, 200)
    assert.deepEqual((await ver('bia')).corpo, { fundo: null, resumo: RESUMO })
    assert.equal((await ver('caio')).status, 404)
    assert.equal((await ver('ana')).status, 404)
    assert.equal((await pedir('GET', '/amigos/nada/perfil')).status, 404)
    assert.equal((await app.request(`/kymera/eu/amigos/${pessoas.ana}/perfil`)).status, 401)
  })

  it('deixa de mostrar a quem foi bloqueado', async () => {
    await enviar(RESUMO)
    await pedir('PUT', `/bloqueios/${pessoas.bia}`)
    assert.equal((await ver('bia')).status, 404)
  })

  it('não entrega as partes escondidas', async () => {
    await enviar(RESUMO)
    const { nivel, horas, jogos, conquistas, jogados, vitrine } = RESUMO
    const casos: [string[], unknown][] = [
      [['nivel'], { horas, jogos, conquistas, jogados, vitrine }],
      [['horas'], { nivel: { numero: 12 }, jogos, conquistas, jogados: [{ nome: 'Farol', appId: '100' }, { nome: 'Vila', appId: null }], vitrine }],
      [['jogos'], { nivel, horas, conquistas, jogados, vitrine }],
      [['jogados'], { nivel, horas, jogos, conquistas, vitrine }],
      [['conquistas'], { nivel: { numero: 12 }, horas, jogos, jogados }],
      [['horas', 'jogados'], { nivel: { numero: 12 }, jogos, conquistas, vitrine }],
      [['nivel', 'horas', 'jogos', 'jogados', 'conquistas'], {}],
      [[], RESUMO]
    ]
    for (const [partes, esperado] of casos) {
      assert.equal((await esconder(...partes)).status, 200)
      assert.deepEqual((await pedir('GET', '/resumo')).corpo, { escondidas: partes })
      assert.deepEqual((await ver('bia')).corpo.resumo, esperado, partes.join())
    }
  })

  it('guarda o que esconder antes do primeiro resumo e não o perde depois', async () => {
    assert.deepEqual((await pedir('GET', '/resumo')).corpo, { escondidas: [] })
    await esconder('horas')
    assert.equal((await ver('bia')).corpo.resumo, null)
    await enviar(RESUMO)
    assert.equal((await ver('bia')).corpo.resumo.horas, undefined)
    assert.equal((await esconder('tudo')).status, 400)
    assert.equal((await pedir('PUT', '/resumo/escondidas', 'ana', {})).status, 400)
  })

  it('não troca um resumo recente do computador pelo do celular', async () => {
    await enviar({ ...RESUMO, jogos: 1 }, true)
    await enviar({ ...RESUMO, jogos: 2 }, true)
    assert.equal((await ver('bia')).corpo.resumo.jogos, 2)
    await enviar(RESUMO)
    await enviar({ ...RESUMO, jogos: 3 }, true)
    assert.equal((await ver('bia')).corpo.resumo.jogos, 87)
    await dono(`update public.resumos_do_perfil set mudou_em = now() - interval '31 days'`)
    await enviar({ ...RESUMO, jogos: 3 }, true)
    assert.equal((await ver('bia')).corpo.resumo.jogos, 3)
  })

  it('recusa o que não é um resumo e descarta o que não conhece', async () => {
    const ruins = [null, {}, { ...RESUMO, horas: -1 }, { ...RESUMO, horas: '9' }, { ...RESUMO, nivel: null }, { ...RESUMO, jogados: 'x' }, { ...RESUMO, jogados: [{ nome: '', segundos: 1 }] }, { ...RESUMO, vitrine: [null] }]
    for (const ruim of ruins) assert.equal((await enviar(ruim)).status, 400)
    const estranha = { ...RESUMO.vitrine[0], icone: 'https://outro.site/x.png', raridade: 900, extra: 1 }
    await enviar({ ...RESUMO, extra: 1, jogados: Array(9).fill({ ...RESUMO.jogados[0], appId: '../x' }), vitrine: [estranha] })
    const { resumo } = (await ver('bia')).corpo
    assert.equal(resumo.extra, undefined)
    assert.equal(resumo.jogados.length, 6)
    assert.equal(resumo.jogados[0].appId, null)
    assert.deepEqual(resumo.vitrine, [{ nome: 'Luz acesa', jogo: 'Farol', icone: null, raridade: null }])
  })

  it('aceita os textos mais longos que passam na leitura', async () => {
    const letra = '\u{1F3AE}'
    const cheio = {
      ...RESUMO,
      jogados: Array(6).fill({ nome: letra.repeat(120), appId: '1234567890', segundos: 999_999_999 }),
      vitrine: Array(3).fill({ nome: letra.repeat(160), jogo: letra.repeat(120), icone: `1234567890/${'a'.repeat(80)}.jpg`, raridade: 12.3456789 })
    }
    assert.equal((await enviar(cheio)).status, 200)
  })

  it('junta contas sem mostrar o que uma delas escondia, e some com a conta', async () => {
    await enviar(RESUMO, false, 'caio')
    await pedir('PUT', '/resumo/escondidas', 'caio', { escondidas: ['conquistas'] })
    await esconder('jogos')
    await banco('ligar_login', { p_eu: pessoas.ana, p_provedor: 'epic', p_sujeito: 'caio', p_rotulo: null, p_juntar: true })
    assert.deepEqual((await pedir('GET', '/resumo')).corpo.escondidas.sort(), ['conquistas', 'jogos'])
    assert.equal((await ver('bia')).corpo.resumo.horas, 321)
    await pedir('DELETE', '')
    assert.equal(await banco('ver_escondidas', { p_eu: pessoas.ana }), null)
  })
})
