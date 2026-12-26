import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import { canalDaPessoa, type Aviso } from '../supabase/functions/kymera/conversas.ts'
import type { Deposito } from '../supabase/functions/kymera/imagens.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const JOGO = 620
const FOTO = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60), Buffer.from([0xff, 0xd9])]).toString('base64')

const guardados = new Set<string>()
let semCopias = false
const deposito: Deposito = {
  async guardar(nome) {
    guardados.add(nome)
  },
  async assinar(nomes, validade) {
    return new Map(nomes.filter((n) => guardados.has(n)).map((n) => [n, `https://arquivos.exemplo/${n}?por=${validade}`]))
  },
  async apagar(nomes) {
    for (const nome of nomes) guardados.delete(nome)
  },
  async copiar(de, para) {
    if (semCopias) throw new Error('fora do ar')
    if (!guardados.has(de)) return false
    guardados.add(para)
    return true
  }
}

let toques: Aviso[] = []
const app = criarServidor({
  chaveSteam: 'x',
  segredo: SEGREDO,
  enderecoPublico: 'https://kymera.exemplo/api',
  banco,
  deposito,
  buscar: (async (entrada: string | URL) => {
    const id = new URL(entrada).searchParams.get('steamids')!
    const nome = { 1: 'Ana', 2: 'Bia', 3: 'Caio', 4: 'Lia' }[id.at(-1)!]
    return Response.json({ response: { players: [{ personaname: nome, avatarfull: 'https://a/a.jpg' }] } })
  }) as typeof fetch,
  campainha: { endereco: 'wss://b', chave: 'publica', tocar: async (avisos) => void toques.push(...avisos) }
})

async function entrar(n: number) {
  const token = new Selo(SEGREDO).criar('sessao', { steamId: `7656119797261170${n}` }, 60)
  const eu = async (method: string, caminho: string, corpo?: unknown) => {
    const resposta = await app.request(`/kymera/eu${caminho}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      ...(corpo !== undefined && { body: JSON.stringify(corpo) })
    })
    return { status: resposta.status, corpo: (await resposta.json()) as any }
  }
  const { corpo } = await eu('POST', '/presenca', { estado: 'online', jogo: { nome: 'Portal 2', appId: '620' } })
  return { eu, codigo: corpo.codigo as string, id: (await eu('GET', '/perfil')).corpo.id as string }
}
type Pessoa = Awaited<ReturnType<typeof entrar>>

async function ficarAmigos(a: Pessoa, b: Pessoa) {
  await a.eu('POST', '/amigos', { codigo: b.codigo })
  await b.eu('PUT', `/amigos/${a.id}`)
}

/** Ana administra. Bia, Caio e Lia estão no servidor da Bia, e Bia e Caio são amigos. */
let ana: Pessoa, bia: Pessoa, caio: Pessoa, lia: Pessoa
let servidor = ''
let canal = 0

const noCanal = async (quem: Pessoa, corpo: object) =>
  (await quem.eu('POST', `/canais/${canal}/mensagens`, { chave: randomUUID(), ...corpo })).corpo.id as number
const lerCanal = async (quem: Pessoa) => (await quem.eu('GET', `/canais/${canal}/mensagens`)).corpo.mensagens as any[]
const naConversa = async (de: Pessoa, para: Pessoa, corpo: object) =>
  (await de.eu('POST', `/conversas/${para.id}`, { chave: randomUUID(), ...corpo })).corpo.id as number
const imagem = async (quem: Pessoa) => {
  const gif = Buffer.alloc(20)
  gif.write('GIF89a', 0)
  gif.writeUInt16LE(200, 6)
  gif.writeUInt16LE(100, 8)
  return (await quem.eu('POST', '/imagens', { imagem: gif.toString('base64') })).corpo.id as string
}
const denunciar = (quem: Pessoa, tipo: string, alvo: string | number, mais: object = {}) =>
  quem.eu('POST', '/denuncias', { tipo, alvo, motivo: 'assedio', texto: '', ...mais })
const fila = async (decididas = false) => (await ana.eu('GET', `/admin/denuncias${decididas ? '?decididas=1' : ''}`)).corpo
const decidir = (id: string, decisao: string, explicacao = 'Contra as regras.', mais: object = { dias: 7 }) =>
  ana.eu('PUT', `/admin/denuncias/${id}/decisao`, { decisao, explicacao, ...mais })
const minhas = async (quem: Pessoa) => (await quem.eu('GET', '/denuncias')).corpo.denuncias as any[]

before(() => montarBanco())
after(() => pg.close())
beforeEach(async () => {
  await limparBanco()
  await pg.exec('reset role; truncate public.servidores, public.denuncias, public.copias_apagadas, public.imagens_apagadas cascade; set role service_role')
  guardados.clear()
  semCopias = false
  ;[ana, bia, caio, lia] = [await entrar(1), await entrar(2), await entrar(3), await entrar(4)]
  await pg.exec(`update public.pessoas set administra = true where id = '${ana.id}'`)
  await ficarAmigos(bia, caio)
  servidor = (await bia.eu('POST', '/servidores', { nome: 'Os Faróis', simbolo: 'gato', cor: 'roxo' })).corpo.id
  const { convite } = (await bia.eu('POST', `/servidores/${servidor}/convite`)).corpo
  await caio.eu('POST', '/convites', { convite })
  await lia.eu('POST', '/convites', { convite })
  canal = (await bia.eu('GET', '/servidores')).corpo.servidores[0].canais[0].id
  toques = []
})

describe('bloqueios', () => {
  const bloquear = (quem: Pessoa, pessoa: Pessoa) => quem.eu('PUT', `/bloqueios/${pessoa.id}`)

  it('desfaz a amizade e fecha a conversa, a ligação e os pedidos dos dois lados', async () => {
    await naConversa(caio, bia, { texto: 'oi' })
    await bia.eu('POST', '/voz/entrar', { amigo: caio.id })
    toques = []
    assert.equal((await bloquear(bia, caio)).status, 200)
    assert.deepEqual((await bia.eu('GET', '/bloqueios')).corpo.bloqueios.map((p: any) => p.nome), ['Caio'])
    for (const [eu, outro] of [[bia, caio], [caio, bia]] as const) {
      assert.deepEqual((await eu.eu('GET', '/amigos')).corpo.amigos, [])
      assert.deepEqual((await eu.eu('GET', '/conversas')).corpo.conversas, [])
      assert.equal((await eu.eu('POST', `/conversas/${outro.id}`, { chave: randomUUID(), texto: 'ei' })).status, 400)
      assert.equal((await eu.eu('POST', '/voz/entrar', { amigo: outro.id })).status, 400)
    }
    assert.equal((await pg.query('select from public.na_voz')).rows.length, 0)
    // Os dois aplicativos buscam de novo, com um aviso que não diz o que houve.
    assert.equal(toques.filter((t) => t.dados.tipo === 'amigos').length, 2)
    const daBia = toques.filter((t) => t.dados.tipo === 'conversas').map((t) => t.canal)
    assert.deepEqual(new Set(daBia), new Set([canalDaPessoa(SEGREDO, bia.id), canalDaPessoa(SEGREDO, caio.id)]))
  })

  it('não conta a quem foi bloqueado, e avisa quem bloqueou', async () => {
    await bloquear(bia, caio)
    const deCaio = await caio.eu('POST', '/amigos', { codigo: bia.codigo })
    const inexistente = await caio.eu('POST', '/amigos', { codigo: 'ZZZZZZZZ' })
    assert.deepEqual(deCaio, inexistente)
    assert.match((await bia.eu('POST', '/amigos', { codigo: caio.codigo })).corpo.erro, /Você bloqueou/)
    assert.deepEqual((await caio.eu('GET', '/bloqueios')).corpo.bloqueios, [])
    assert.equal(JSON.stringify((await caio.eu('GET', `/servidores/${servidor}/membros`)).corpo).includes('bloqueada'), false)
  })

  it('desbloquear não refaz a amizade, mas deixa pedir de novo, e a conversa volta', async () => {
    await naConversa(caio, bia, { texto: 'oi' })
    await bloquear(bia, caio)
    await bia.eu('DELETE', `/bloqueios/${caio.id}`)
    assert.deepEqual((await bia.eu('GET', '/amigos')).corpo.amigos, [])
    await ficarAmigos(bia, caio)
    assert.equal((await bia.eu('GET', `/conversas/${caio.id}`)).corpo.mensagens.length, 1)
  })

  it('quem é bloqueado não desbloqueia, e cada um tem o seu bloqueio', async () => {
    await bloquear(bia, caio)
    await caio.eu('DELETE', `/bloqueios/${bia.id}`)
    assert.equal((await bia.eu('GET', '/bloqueios')).corpo.bloqueios.length, 1)
    await bloquear(caio, bia)
    await bia.eu('DELETE', `/bloqueios/${caio.id}`)
    assert.equal((await caio.eu('GET', '/bloqueios')).corpo.bloqueios.length, 1)
  })

  it('nos servidores, marca as mensagens, não as conta como novas e esconde quem está online', async () => {
    await bloquear(bia, caio)
    await noCanal(caio, { texto: 'olá' })
    await noCanal(lia, { texto: 'boa' })
    assert.deepEqual((await lerCanal(bia)).map((m) => m.bloqueada), [true, undefined])
    assert.deepEqual((await lerCanal(caio)).map((m) => m.bloqueada), [undefined, undefined])
    const { servidores, bloqueadas } = (await bia.eu('GET', '/servidores')).corpo
    assert.equal(servidores[0].canais[0].novas, 1)
    assert.deepEqual(bloqueadas, [caio.id])
    const membro = async (quem: Pessoa, nome: string) =>
      (await quem.eu('GET', `/servidores/${servidor}/membros`)).corpo.membros.find((m: any) => m.nome === nome)
    const [caioParaBia, biaParaCaio, liaParaBia] = [await membro(bia, 'Caio'), await membro(caio, 'Bia'), await membro(bia, 'Lia')]
    assert.deepEqual([caioParaBia.estado, caioParaBia.jogo, caioParaBia.bloqueada], ['offline', null, true])
    assert.deepEqual([biaParaCaio.estado, biaParaCaio.jogo], ['offline', null])
    assert.equal(liaParaBia.estado, 'online')
    // Quem a dona bloqueou é assunto dela.
    assert.equal(JSON.stringify((await ana.eu('GET', `/admin/servidores/${servidor}/membros`)).corpo).includes('bloqueada'), false)
  })

  it('tira as análises de quem foi bloqueado', async () => {
    await caio.eu('PUT', `/jogos/${JOGO}/analise`, { recomenda: true, texto: 'Bom', spoiler: false, segundos: 60 })
    const total = async () => (await bia.eu('GET', `/jogos/${JOGO}/analises`)).corpo.total
    assert.equal(await total(), 1)
    await bloquear(bia, caio)
    assert.equal(await total(), 0)
  })

  it('recusa a própria conta e a que não existe', async () => {
    for (const id of [bia.id, randomUUID(), 'x']) assert.equal((await bia.eu('PUT', `/bloqueios/${id}`)).status, 400)
  })

  it('segue a pessoa quando duas contas viram uma, e vale mais que a amizade', async () => {
    await bloquear(lia, caio)
    await denunciar(lia, 'pessoa', caio.id)
    // A conta da Lia entra na da Bia, que era amiga do Caio.
    await pg.exec(`update public.logins set provedor = 'google' where pessoa = '${bia.id}';
      update public.logins set pessoa = '${bia.id}' where pessoa = '${lia.id}'`)
    const { rows } = await pg.query(`select public.bloqueou('${bia.id}', '${caio.id}') as b, public.sao_amigos('${bia.id}', '${caio.id}') as a,
      (select de = '${bia.id}' from public.denuncias) as d`)
    assert.deepEqual(rows, [{ b: true, a: false, d: true }])
  })
})

describe('denúncias', () => {
  it('leva só a mensagem denunciada, com quem enviou e quem denunciou', async () => {
    await noCanal(caio, { texto: 'antes, em particular' })
    const id = await noCanal(caio, { texto: 'uma ofensa', imagens: [await imagem(caio)] })
    await noCanal(lia, { texto: 'depois' })
    assert.equal((await denunciar(bia, 'canal', id, { texto: 'Ele repete isso.' })).status, 200)
    const { total, denuncias } = await fila()
    assert.equal(total, 1)
    assert.equal((await ana.eu('GET', '/admin/resumo')).corpo.denuncias, 1)
    const [d] = denuncias
    assert.deepEqual([d.tipo, d.motivo, d.texto, d.de.nome, d.acusada.nome], ['canal', 'assedio', 'Ele repete isso.', 'Bia', 'Caio'])
    assert.deepEqual([d.copia.texto, d.copia.servidor, d.copia.canal], ['uma ofensa', 'Os Faróis', 'geral'])
    const inteira = (await ana.eu('GET', `/admin/denuncias/${d.id}`)).corpo
    assert.match(inteira.denuncia.imagens[0].endereco, /\/denuncias\/[\w-]+\?por=3600$/)
    assert.doesNotMatch(JSON.stringify([denuncias, inteira]), /em particular|depois/)
  })

  it('guarda a cópia mesmo se quem enviou apagar a mensagem', async () => {
    const arquivo = await imagem(caio)
    const id = await naConversa(caio, bia, { texto: 'ameaça', imagens: [arquivo] })
    await denunciar(bia, 'conversa', id)
    await caio.eu('DELETE', `/mensagens/${id}`)
    assert.deepEqual([...guardados], [`denuncias/${arquivo}`])
    const [d] = (await fila()).denuncias
    assert.equal(d.copia.texto, 'ameaça')
    assert.equal((await decidir(d.id, 'remover')).status, 200)
    assert.deepEqual([...guardados], [`denuncias/${arquivo}`])
  })

  it('só aceita o que a pessoa vê e não é dela', async () => {
    const daBia = await naConversa(bia, caio, { texto: 'oi' })
    const noServidor = await noCanal(caio, { texto: 'x' })
    assert.equal((await denunciar(lia, 'conversa', daBia)).status, 400)
    assert.match((await denunciar(bia, 'conversa', daBia)).corpo.erro, /é seu/)
    await lia.eu('DELETE', `/servidores/${servidor}/membros/eu`)
    assert.equal((await denunciar(lia, 'canal', noServidor)).status, 400)
    assert.equal((await denunciar(lia, 'servidor', servidor)).status, 400)
    for (const [tipo, alvo] of [['canal', servidor], ['pessoa', '1'], ['pessoa', randomUUID()], ['toString', '1'], ['canal', "1' or 1=1"]] as const) {
      assert.equal((await denunciar(bia, tipo, alvo)).status, 400, `${tipo} ${alvo}`)
    }
    assert.equal((await denunciar(bia, 'pessoa', caio.id, { motivo: 'nada' })).status, 400)
    assert.match((await denunciar(bia, 'pessoa', caio.id, { motivo: 'outro' })).corpo.erro, /Conte/)
    assert.equal((await fila()).total, 0)
  })

  it('a mesma denúncia não entra duas vezes, e há um limite por dia', async () => {
    const [um, dois] = [await denunciar(bia, 'pessoa', caio.id), await denunciar(bia, 'pessoa', caio.id.toUpperCase())]
    assert.equal(um.corpo.id, dois.corpo.id)
    await pg.exec(`insert into public.denuncias (de, tipo, alvo, motivo, copia) select '${bia.id}', 'canal', n::text, 'golpe', '{}' from generate_series(1, 19) n`)
    assert.match((await denunciar(bia, 'servidor', servidor)).corpo.erro, /é seu/)
    assert.match((await denunciar(bia, 'pessoa', lia.id)).corpo.erro, /20 denúncias/)
  })

  it('remover apaga só o que foi denunciado e avisa quem está com o canal aberto', async () => {
    const id = await noCanal(caio, { texto: 'ofensa' })
    await noCanal(caio, { texto: 'normal' })
    await denunciar(bia, 'canal', id)
    await denunciar(lia, 'canal', id, { motivo: 'odio' })
    toques = []
    const [d] = (await fila()).denuncias
    assert.equal(d.mesmoAlvo, 1)
    await decidir(d.id, 'remover')
    assert.deepEqual((await lerCanal(lia)).map((m) => m.texto), ['normal'])
    assert.deepEqual(toques.map((t) => t.dados), [{ servidor, tipo: 'apagada', canal }])
    // A decisão vale para todos que denunciaram a mesma mensagem.
    assert.equal((await fila()).total, 0)
    assert.equal((await fila(true)).total, 2)
    assert.equal((await decidir(d.id, 'manter')).status, 409)
    assert.equal((await caio.eu('GET', '/perfil')).status, 200)
  })

  it('remove a mensagem da conversa, a análise, o perfil e o servidor', async () => {
    const mensagem = await naConversa(caio, bia, { texto: 'ofensa' })
    await caio.eu('PUT', `/jogos/${JOGO}/analise`, { recomenda: true, texto: 'ofensa', spoiler: false, segundos: 60 })
    const [analise] = (await bia.eu('GET', `/jogos/${JOGO}/analises`)).corpo.analises
    assert.equal((await caio.eu('PUT', '/perfil', { nome: 'Caio', descricao: 'ofensa', foto: FOTO })).status, 200)
    await denunciar(bia, 'conversa', mensagem)
    await denunciar(bia, 'analise', analise.id)
    await denunciar(bia, 'pessoa', caio.id)
    await denunciar(lia, 'pessoa', caio.id, { motivo: 'falsa' })
    await denunciar(caio, 'servidor', servidor)
    const { denuncias } = await fila()
    // Lia não é amiga e não vê a descrição.
    assert.deepEqual(denuncias.map((d: any) => d.copia.texto ?? d.copia.servidor), ['ofensa', 'ofensa', 'ofensa', '', 'Os Faróis'])
    assert.equal('foto' in denuncias[2].copia, false)
    assert.equal((await ana.eu('GET', `/admin/denuncias/${denuncias[2].id}`)).corpo.denuncia.foto, FOTO)
    toques = []
    for (const d of denuncias.toSpliced(3, 1)) assert.equal((await decidir(d.id, 'remover')).status, 200, d.tipo)
    assert.equal(toques.filter((t) => t.dados.tipo === 'conversas').length, 2)
    assert.equal((await fila()).total, 0)
    assert.deepEqual((await bia.eu('GET', `/conversas/${caio.id}`)).corpo.mensagens, [])
    assert.equal((await bia.eu('GET', `/jogos/${JOGO}/analises`)).corpo.total, 0)
    assert.deepEqual((await pg.query(`select descricao, avatar, foto_escolhida from public.pessoas where id = '${caio.id}'`)).rows, [{ descricao: '', avatar: null, foto_escolhida: false }])
    assert.deepEqual((await bia.eu('GET', '/servidores')).corpo.servidores, [])
  })

  it('suspender tira o conteúdo e a pessoa, mas nunca quem administra', async () => {
    const id = await noCanal(caio, { texto: 'ofensa' })
    const { corpo } = await denunciar(bia, 'canal', id)
    await decidir(corpo.id, 'suspender')
    assert.deepEqual(await lerCanal(bia), [])
    assert.equal((await caio.eu('GET', '/perfil')).status, 401)
    const outra = await denunciar(bia, 'pessoa', ana.id)
    assert.equal((await decidir(outra.corpo.id, 'suspender')).status, 409)
    assert.equal((await fila()).total, 1)
    // O servidor continua quando só o dono é suspenso.
    const doServidor = await denunciar(lia, 'servidor', servidor)
    await decidir(doServidor.corpo.id, 'suspender')
    assert.equal((await lia.eu('GET', '/servidores')).corpo.servidores.length, 1)
  })

  it('nenhuma denúncia suspende sozinha, nem com muitas pessoas', async () => {
    for (const quem of [bia, lia, ana]) await denunciar(quem, 'pessoa', caio.id, { motivo: 'menor' })
    assert.equal((await fila()).total, 3)
    assert.equal((await caio.eu('GET', '/perfil')).status, 200)
  })

  it('a suspensão tem prazo e acaba sozinha', async () => {
    const { corpo } = await denunciar(bia, 'pessoa', caio.id)
    for (const dias of [undefined, 0, 1.5, 366]) assert.equal((await decidir(corpo.id, 'suspender', 'x', { dias })).status, 400)
    assert.equal((await decidir(corpo.id, 'suspender', 'x', { dias: 7 })).status, 200)
    const fora = await caio.eu('GET', '/perfil')
    assert.equal(fora.status, 401)
    assert.match(fora.corpo.erro, /Motivo: x Para contestar, escreva para kymera@ornsoft/)
    assert.match(fora.corpo.erro, /suspensa até \d\d\/\d\d\/\d{4}/)
    assert.equal((await ana.eu('GET', '/admin/resumo')).corpo.suspensas, 1)
    // Outra mais curta não encurta a que já vale.
    await banco('admin_suspender', { p_pessoa: caio.id, p_suspensa: true, p_dias: 1 })
    const resta = async () => (await pg.query<{ d: number }>(`select round(extract(epoch from suspensa_ate - now()) / 86400)::int as d from public.pessoas where id = '${caio.id}'`)).rows[0]!.d
    assert.equal(await resta(), 7)
    await pg.exec(`update public.pessoas set suspensa_ate = now() - interval '1 second' where id = '${caio.id}'`)
    assert.equal((await caio.eu('GET', '/perfil')).status, 200)
    assert.equal((await ana.eu('GET', '/admin/resumo')).corpo.suspensas, 0)
    // Quem volta lê a decisão e pode contestar.
    assert.deepEqual((await minhas(caio)).map((d) => [d.decisao, d.dias, d.podeContestar]), [['suspender', 7, true]])
  })

  it('banir por um crime exige o laudo, e a suspensão vale enquanto ele não sai', async () => {
    const { corpo } = await denunciar(bia, 'pessoa', caio.id, { motivo: 'menor' })
    const outra = await denunciar(bia, 'pessoa', lia.id)
    const semLaudo = await decidir(corpo.id, 'banir', 'x', {})
    assert.deepEqual([semLaudo.status, /laudo/.test(semLaudo.corpo.erro)], [400, true])
    assert.equal((await decidir(outra.corpo.id, 'banir', 'x', { crime: true, laudo: ' ' })).status, 400)
    assert.equal((await caio.eu('GET', '/perfil')).status, 200)
    await decidir(corpo.id, 'suspender', 'Em investigação.', { dias: 30 })
    assert.equal((await decidir(corpo.id, 'remover')).status, 409)
    assert.equal((await decidir(corpo.id, 'banir', 'Confirmado.', { laudo: 'Laudo 12/2026' })).status, 200)
    const [d] = (await fila(true)).denuncias
    assert.deepEqual([d.decisao, d.laudo, d.dias, d.acusada.suspensa, d.acusada.suspensaAte], ['banir', 'Laudo 12/2026', null, true, null])
    assert.doesNotMatch(JSON.stringify(await minhas(bia)), /Laudo/)
    // Uma suspensão depois do banimento não o encurta.
    await banco('admin_suspender', { p_pessoa: caio.id, p_suspensa: true, p_dias: 1 })
    assert.match((await caio.eu('GET', '/perfil')).corpo.erro, /suspensa pela/)
    // Sem crime, o banimento não precisa de laudo.
    assert.equal((await decidir(outra.corpo.id, 'banir', 'x', {})).status, 200)
  })

  it('conta a decisão aos dois lados, sem dizer ao autor quem denunciou', async () => {
    const id = await noCanal(caio, { texto: 'ofensa' })
    await denunciar(bia, 'canal', id, { texto: 'segredo da Bia' })
    await denunciar(lia, 'canal', id)
    assert.deepEqual([(await minhas(bia))[0].emAnalise, (await minhas(caio)).length], [true, 0])
    await decidir((await fila()).denuncias[0].id, 'remover', 'Ofende outra pessoa.')
    const [daBia] = await minhas(bia)
    assert.deepEqual([daBia.papel, daBia.decisao, daBia.explicacao, daBia.nova, daBia.nome, daBia.podeContestar], ['denunciante', 'remover', 'Ofende outra pessoa.', true, 'Caio', false])
    const doCaio = await minhas(caio)
    assert.equal(doCaio.length, 1)
    assert.deepEqual([doCaio[0].papel, doCaio[0].explicacao, doCaio[0].trecho, doCaio[0].podeContestar], ['autor', 'Ofende outra pessoa.', 'ofensa', true])
    assert.doesNotMatch(JSON.stringify(doCaio), new RegExp(`segredo|Bia|Lia|${bia.id}|${lia.id}`))
    await caio.eu('PUT', '/denuncias/vistas')
    assert.deepEqual([(await minhas(caio))[0].nova, (await minhas(bia))[0].nova], [false, true])
  })

  it('não conta ao autor uma denúncia que não deu em nada', async () => {
    const { corpo } = await denunciar(bia, 'pessoa', caio.id)
    await decidir(corpo.id, 'manter')
    assert.deepEqual(await minhas(caio), [])
    assert.deepEqual([(await minhas(bia))[0].decisao, (await minhas(bia))[0].podeContestar], ['manter', true])
  })

  it('cada decisão pode ser contestada uma vez, só por quem perdeu', async () => {
    const id = await noCanal(caio, { texto: 'ofensa' })
    await denunciar(bia, 'canal', id)
    await denunciar(lia, 'canal', id)
    const contestar = (quem: Pessoa, qual: string, texto = 'Foi uma piada.') => quem.eu('POST', `/denuncias/${qual}/contestacao`, { texto })
    const [aberta] = (await fila()).denuncias
    assert.equal((await contestar(bia, aberta.id)).status, 409)
    await decidir(aberta.id, 'remover')
    const [doCaio] = await minhas(caio)
    assert.equal((await contestar(bia, doCaio.id)).status, 409)
    assert.equal((await contestar(caio, doCaio.id, ' ')).status, 400)
    assert.equal((await contestar(caio, doCaio.id)).status, 200)
    assert.equal((await contestar(caio, doCaio.id)).status, 409)
    const { total, denuncias } = await fila()
    assert.deepEqual([total, denuncias[0].contestacao, denuncias[0].contestadaPor, denuncias[0].decisao], [2, 'Foi uma piada.', 'autor', 'remover'])
    await decidir(denuncias[1].id, 'manter', 'Era uma piada mesmo.')
    assert.equal((await fila()).total, 0)
    const depois = await minhas(caio)
    assert.deepEqual(depois.map((d) => [d.decisao, d.podeContestar, d.explicacao]), [['manter', false, 'Era uma piada mesmo.']])
    assert.deepEqual([(await minhas(bia))[0].podeContestar, (await minhas(lia))[0].decisao], [false, 'manter'])
  })

  it('não decide sem um motivo escrito nem sem a cópia das imagens', async () => {
    semCopias = true
    const id = await noCanal(caio, { imagens: [await imagem(caio)] })
    const { corpo, status } = await denunciar(bia, 'canal', id)
    assert.equal(status, 200)
    assert.equal((await decidir(corpo.id, 'remover', ' ')).status, 400)
    assert.equal((await decidir(corpo.id, 'apagar tudo')).status, 400)
    assert.equal((await decidir(corpo.id, 'remover')).status, 502)
    assert.equal((await lerCanal(bia)).length, 1)
    semCopias = false
    assert.equal((await decidir(corpo.id, 'remover')).status, 200)
    assert.match((await ana.eu('GET', `/admin/denuncias/${corpo.id}`)).corpo.denuncia.imagens[0].endereco, /denuncias/)
  })

  it('apaga a cópia 180 dias depois da decisão, menos as que envolvem menores', async () => {
    const [uma, outra] = [await imagem(caio), await imagem(caio)]
    const ids = []
    for (const [arquivo, motivo] of [[uma, 'odio'], [outra, 'menor']]) {
      const { corpo } = await denunciar(bia, 'canal', await noCanal(caio, { imagens: [arquivo] }), { motivo })
      await decidir(corpo.id, 'remover')
      ids.push(corpo.id)
    }
    const envelhecer = (dias: number) => pg.exec(`update public.denuncias set decidida_em = now() - interval '${dias} days'`)
    await envelhecer(179)
    await fila()
    assert.equal(guardados.size, 2)
    await envelhecer(181)
    await fila()
    assert.deepEqual([...guardados], [`denuncias/${outra}`])
    assert.deepEqual((await fila(true)).denuncias.map((d: any) => d.id), [ids[1]])
  })

  it('a denúncia continua quando uma das contas é apagada', async () => {
    const id = await noCanal(caio, { texto: 'ofensa' })
    const { corpo } = await denunciar(lia, 'canal', id)
    await lia.eu('DELETE', '')
    await caio.eu('DELETE', '')
    const [d] = (await fila()).denuncias
    assert.deepEqual([d.de, d.acusada, d.copia.nome, d.copia.texto], [null, null, 'Caio', 'ofensa'])
    assert.equal((await decidir(corpo.id, 'suspender')).status, 409)
    assert.equal((await decidir(corpo.id, 'remover')).status, 200)
  })

  it('promover suspensão para banimento atualiza irmãs e exige laudo se houver irmã de crime', async () => {
    const id = await noCanal(caio, { texto: 'grave' })
    const um = (await denunciar(bia, 'canal', id, { motivo: 'odio' })).corpo.id
    const dois = (await denunciar(lia, 'canal', id, { motivo: 'menor' })).corpo.id
    assert.equal((await decidir(um, 'suspender', 'Em investigação.', { dias: 7 })).status, 200)
    assert.equal((await decidir(um, 'banir', 'Banido.')).status, 400)
    assert.equal((await decidir(um, 'banir', 'Banido.', { laudo: 'Laudo 123.' })).status, 200)
    const fechadas = (await fila(true)).denuncias.filter((d: any) => [um, dois].includes(d.id))
    assert.deepEqual(fechadas.map((d: any) => [d.decisao, d.laudo]), [['banir', 'Laudo 123.'], ['banir', 'Laudo 123.']])
  })

  it('deixa o autor contestar remoção depois que o denunciante contestou manter', async () => {
    const contestar = (quem: Pessoa, qual: string, texto: string) => quem.eu('POST', `/denuncias/${qual}/contestacao`, { texto })
    const id = await noCanal(caio, { texto: 'duvida' })
    const denuncia = (await denunciar(bia, 'canal', id)).corpo.id
    assert.equal((await decidir(denuncia, 'manter', 'Nada demais.')).status, 200)
    assert.equal((await contestar(bia, denuncia, 'Revejam.')).status, 200)
    assert.equal((await decidir(denuncia, 'remover', 'Reavaliado.')).status, 200)
    const [doCaio] = await minhas(caio)
    assert.equal(doCaio.podeContestar, true)
    assert.equal((await contestar(caio, doCaio.id, 'Foi fora de contexto.')).status, 200)
  })
})
