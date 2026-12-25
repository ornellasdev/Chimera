import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import { criarDeposito, lerGif, lerImagem, type Deposito } from '../supabase/functions/kymera/imagens.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const KLIPY = 'https://static.klipy.com/ii/abc/festa.webp'
const GIF = { id: 'festa-123', endereco: KLIPY, largura: 320, altura: 180, descricao: 'Gente dançando' }

/** Um WebP simples de 1 cor, com os lados escritos no cabeçalho como o navegador escreve. */
function webp(largura: number, altura: number, { sobra = 0, camera = false } = {}): string {
  const bytes = Buffer.alloc(30 + sobra)
  bytes.write('RIFF', 0)
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WEBPVP8X', 8)
  bytes.writeUInt32LE(10, 16)
  bytes[20] = camera ? 0x08 : 0
  bytes.writeUIntLE(largura - 1, 24, 3)
  bytes.writeUIntLE(altura - 1, 27, 3)
  return bytes.toString('base64')
}
function gif(largura: number, altura: number): string {
  const bytes = Buffer.alloc(20)
  bytes.write('GIF89a', 0)
  bytes.writeUInt16LE(largura, 6)
  bytes.writeUInt16LE(altura, 8)
  return bytes.toString('base64')
}

/** O Storage de mentira. */
const guardados = new Map<string, string>()
let assinaturas = 0
let fora = false
const deposito: Deposito = {
  async guardar(nome, _, tipo) {
    if (fora) throw new Error('fora do ar')
    guardados.set(nome, tipo)
  },
  async assinar(nomes) {
    if (fora) throw new Error('fora do ar')
    assinaturas++
    return new Map(nomes.filter((n) => guardados.has(n)).map((n) => [n, `https://arquivos.exemplo/${n}?token=${assinaturas}`]))
  },
  async apagar(nomes) {
    if (fora) throw new Error('fora do ar')
    for (const nome of nomes) guardados.delete(nome)
  },
  async copiar(de, para) {
    if (!guardados.has(de)) return false
    guardados.set(para, guardados.get(de)!)
    return true
  }
}
const configuracao = {
  chaveSteam: 'x',
  segredo: SEGREDO,
  enderecoPublico: 'https://kymera.exemplo/api',
  banco,
  buscar: (async (entrada: string | URL) => {
    const id = new URL(entrada).searchParams.get('steamids')!
    return Response.json({ response: { players: [{ personaname: `Pessoa ${id.at(-1)}`, avatarfull: 'https://a/a.jpg' }] } })
  }) as typeof fetch
}
const app = criarServidor({ ...configuracao, deposito, gifs: 'chave-do-klipy' })
const semNada = criarServidor(configuracao)

function entrar(steamId: string, servidor = app) {
  const token = new Selo(SEGREDO).criar('sessao', { steamId }, 60)
  const pedir = async (method: string, caminho: string, corpo?: unknown) => {
    const resposta = await servidor.request(`/kymera/eu${caminho}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      ...(corpo !== undefined && { body: JSON.stringify(corpo) })
    })
    return { status: resposta.status, corpo: (await resposta.json()) as any }
  }
  return {
    pedir,
    id: async () => (await pedir('GET', '/perfil')).corpo.id as string,
    guardar: async (corpo: unknown = { imagem: webp(1600, 900), previa: webp(640, 360) }) => {
      const { status, corpo: resposta } = await pedir('POST', '/imagens', corpo)
      assert.equal(status, 200, resposta.erro)
      return resposta.id as string
    }
  }
}
type Pessoa = ReturnType<typeof entrar>

async function ficarAmigos(a: Pessoa, b: Pessoa) {
  const ver = async (p: Pessoa) => (await p.pedir('POST', '/presenca', { estado: 'online', jogo: null })).corpo
  await a.pedir('POST', '/amigos', { codigo: (await ver(b)).codigo })
  await b.pedir('PUT', `/amigos/${(await ver(b)).recebidos[0].id}`)
}

describe('imagens e GIFs nas mensagens', () => {
  const [ana, bia, caio] = ['1', '2', '3'].map((n) => entrar(`7656119797261150${n}`)) as [Pessoa, Pessoa, Pessoa]
  let [idAna, idBia, servidor] = ['', '', '']
  let canal = 0

  const noCanal = (quem: Pessoa, corpo: object) => quem.pedir('POST', `/canais/${canal}/mensagens`, { chave: randomUUID(), ...corpo })
  const lerCanal = async (quem: Pessoa) => (await quem.pedir('GET', `/canais/${canal}/mensagens`)).corpo.mensagens as any[]
  const naConversa = (corpo: object) => ana.pedir('POST', `/conversas/${idBia}`, { chave: randomUUID(), ...corpo })
  const lerConversa = async () => (await bia.pedir('GET', `/conversas/${idAna}`)).corpo.mensagens as any[]

  before(() => montarBanco())
  after(() => pg.close())
  beforeEach(async () => {
    await limparBanco()
    await pg.exec('reset role; truncate public.imagens_apagadas; set role service_role')
    guardados.clear()
    assinaturas = 0
    fora = false
    ;[idAna, idBia] = await Promise.all([ana.id(), bia.id()])
    await caio.id()
    await ficarAmigos(ana, bia)
    servidor = (await ana.pedir('POST', '/servidores', { nome: 'Os Faróis', simbolo: 'gato', cor: 'roxo' })).corpo.id
    const { convite } = (await ana.pedir('POST', `/servidores/${servidor}/convite`)).corpo
    await bia.pedir('POST', '/convites', { convite })
    canal = (await bia.pedir('GET', '/servidores')).corpo.servidores[0].canais[0].id
  })

  it('leva imagens no canal, na ordem escolhida, com ou sem texto', async () => {
    const [um, dois] = [await ana.guardar(), await ana.guardar({ imagem: gif(200, 100) })]
    assert.equal((await noCanal(ana, { texto: 'olha', imagens: [dois, um] })).status, 200)
    const tres = await ana.guardar()
    assert.equal((await noCanal(ana, { imagens: [tres] })).status, 200)
    const [primeira, segunda] = await lerCanal(bia)
    assert.equal(primeira.texto, 'olha')
    assert.deepEqual(primeira.imagens.map((i: any) => [i.id, i.largura, i.altura]), [[dois, 200, 100], [um, 1600, 900]])
    assert.match(primeira.imagens[1].previa, new RegExp(`/${um}-previa\\?`))
    // Sem a cópia menor, vale a inteira.
    assert.equal(primeira.imagens[0].previa, primeira.imagens[0].endereco)
    assert.deepEqual([segunda.texto, segunda.imagens.length], ['', 1])
    assert.deepEqual([guardados.get(dois), guardados.get(um)], ['image/gif', 'image/webp'])
  })

  it('leva imagens e GIFs na conversa, e a lista só diz que há um anexo', async () => {
    await naConversa({ texto: '', imagens: [await ana.guardar()] })
    const ultima = async () => (await bia.pedir('GET', '/conversas')).corpo.conversas[0].ultima
    assert.deepEqual([(await ultima()).texto, (await ultima()).anexo], ['', 'imagem'])
    await naConversa({ gif: GIF })
    assert.equal((await ultima()).anexo, 'gif')
    await naConversa({ texto: 'oi' })
    assert.equal('anexo' in (await ultima()), false)
    const [comImagem, comGif, soTexto] = await lerConversa()
    assert.equal(comImagem.imagens.length, 1)
    assert.deepEqual(comGif.gif, GIF)
    assert.deepEqual(['gif' in soTexto, 'imagens' in soTexto], [false, false])
  })

  it('usa o mesmo endereço para todos até ele estar perto de vencer', async () => {
    await noCanal(ana, { imagens: [await ana.guardar()] })
    const endereco = async (quem: Pessoa) => (await lerCanal(quem))[0].imagens[0].endereco
    const primeiro = await endereco(ana)
    assert.equal(await endereco(bia), primeiro)
    assert.equal(assinaturas, 1)
    await pg.exec(`update public.imagens set vencem_em = now() + interval '1 day'`)
    assert.notEqual(await endereco(bia), primeiro)
    assert.equal(assinaturas, 2)
  })

  it('mostra a mensagem mesmo se os arquivos não responderem', async () => {
    await noCanal(ana, { texto: 'olha', imagens: [await ana.guardar()] })
    fora = true
    const [mensagem] = await lerCanal(bia)
    assert.deepEqual([mensagem.texto, mensagem.imagens[0].endereco, mensagem.imagens[0].largura], ['olha', null, 1600])
  })

  it('não guarda nem conta a imagem que não subiu', async () => {
    fora = true
    const { status } = await ana.pedir('POST', '/imagens', { imagem: webp(10, 10) })
    assert.equal(status, 502)
    assert.equal((await pg.query('select from public.imagens')).rows.length, 0)
  })

  it('só usa imagens da própria pessoa, uma vez e enquanto existem', async () => {
    const minha = await ana.guardar()
    const recusada = async (quem: Pessoa, imagens: unknown) => {
      const { status, corpo } = await noCanal(quem, { texto: 'x', imagens })
      assert.equal(status, 400)
      return corpo.erro as string
    }
    assert.match(await recusada(bia, [minha]), /não está mais guardada/)
    assert.match(await recusada(ana, [randomUUID()]), /não está mais guardada/)
    assert.match(await recusada(ana, [minha, minha]), /até 4 imagens/)
    assert.match(await recusada(ana, Array.from({ length: 5 }, () => randomUUID())), /até 4 imagens/)
    assert.match(await recusada(ana, ["x' or 1=1"]), /até 4 imagens/)
    assert.equal((await noCanal(ana, { imagens: [minha] })).status, 200)
    assert.match(await recusada(ana, [minha]), /não está mais guardada/)
    assert.equal((await lerCanal(ana)).length, 1)
  })

  it('envia uma vez só quando o aplicativo repete o pedido', async () => {
    const corpo = { chave: randomUUID(), imagens: [await ana.guardar()] }
    const [um, dois] = [await noCanal(ana, corpo), await noCanal(ana, corpo)]
    assert.deepEqual([um.status, dois.status, um.corpo.id], [200, 200, dois.corpo.id])
    const conversa = { chave: randomUUID(), imagens: [await ana.guardar()] }
    assert.equal((await naConversa(conversa)).corpo.id, (await naConversa(conversa)).corpo.id)
  })

  it('apaga os arquivos junto com a mensagem, o servidor e a conta', async () => {
    const [um, dois, tres] = [await ana.guardar(), await bia.guardar(), await bia.guardar()]
    const { id } = (await noCanal(ana, { imagens: [um] })).corpo
    await noCanal(bia, { imagens: [dois] })
    await bia.pedir('POST', `/conversas/${idAna}`, { chave: randomUUID(), imagens: [tres] })
    assert.equal(guardados.size, 6)
    await ana.pedir('DELETE', `/canais/${canal}/mensagens/${id}`)
    assert.equal(guardados.has(um), false)
    assert.equal(guardados.size, 4)
    await ana.pedir('DELETE', `/servidores/${servidor}`)
    assert.deepEqual([...guardados.keys()], [tres, `${tres}-previa`])
    // Com os arquivos fora do ar, a conta sai na hora e eles saem depois.
    fora = true
    assert.equal((await bia.pedir('DELETE', '')).status, 200)
    assert.equal(guardados.size, 2)
    fora = false
    await ana.pedir('DELETE', '/mensagens/1')
    assert.equal(guardados.size, 0)
  })

  it('apaga em uma hora o que não foi enviado', async () => {
    const [velha, nova] = [await ana.guardar(), await ana.guardar()]
    await pg.exec(`update public.imagens set criada_em = now() - interval '61 minutes' where id = '${velha}'`)
    const outra = await bia.guardar()
    assert.deepEqual([...guardados.keys()].filter((n) => !n.endsWith('-previa')), [nova, outra])
  })

  it('para no limite de espaço de cada um e no de todos', async () => {
    const id = await ana.guardar()
    const encher = (mb: number) => pg.exec(`update public.imagens set bytes = ${mb} * 1024 * 1024 where id = '${id}'`)
    await encher(50)
    const recusa = async (quem: Pessoa) => (await quem.pedir('POST', '/imagens', { imagem: webp(10, 10) })).corpo.erro
    assert.match(await recusa(ana), /ocupam 50 MB/)
    assert.equal(await recusa(bia), undefined)
    await encher(500)
    assert.match(await recusa(bia), /espaço do Kymera para imagens acabou/)
    await encher(1)
    await pg.exec(`insert into public.imagens (de, largura, altura, bytes, tem_previa) select '${idAna}', 1, 1, 1, false from generate_series(1, 59)`)
    assert.match(await recusa(ana), /60 imagens na última hora/)
  })

  it('só guarda imagens de verdade, sem os dados da câmera', async () => {
    const recusada = async (corpo: unknown) => assert.equal((await ana.pedir('POST', '/imagens', corpo)).status, 400)
    await recusada(null)
    await recusada({ imagem: 'não é base64' })
    await recusada({ imagem: Buffer.from('<svg onload="x">').toString('base64') })
    await recusada({ imagem: webp(10, 10, { camera: true }) })
    await recusada({ imagem: webp(20_000, 10) })
    await recusada({ imagem: gif(0, 10) })
    await recusada({ imagem: webp(10, 10, { sobra: 3 * 1024 * 1024 }) })
    await recusada({ imagem: webp(10, 10), previa: webp(10, 10, { sobra: 300 * 1024 }) })
    assert.equal(guardados.size, 0)
    // Perto do limite, a imagem ainda passa.
    await ana.guardar({ imagem: webp(4000, 3000, { sobra: 3 * 1024 * 1024 - 30 }), previa: webp(640, 480, { sobra: 200 * 1024 }) })
  })

  it('mede os três tipos de WebP e o GIF', () => {
    const lados = (base64: string) => {
      const { largura, altura } = lerImagem(base64, 1000)!
      return [largura, altura]
    }
    // Feitos pelo Chromium: com perda, 33 por 17, e sem perda, 5 por 300.
    const perda = Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBPVP8 \0\0\0\0'), Buffer.from([0x30, 1, 0, 0x9d, 1, 0x2a, 33, 0, 17, 0])])
    const semPerda = Buffer.from('RIFF\0\0\0\0WEBPVP8L\0\0\0\0\x2f\0\0\0\0', 'latin1')
    semPerda.writeUInt32LE(4 + 299 * 2 ** 14, 21)
    assert.deepEqual(lados(perda.toString('base64')), [33, 17])
    assert.deepEqual(lados(semPerda.toString('base64')), [5, 300])
    assert.deepEqual(lados(webp(16_384, 1)), [16_384, 1])
    assert.deepEqual(lados(gif(498, 280)), [498, 280])
  })

  it('só aceita GIFs do KLIPY', () => {
    assert.deepEqual(lerGif({ ...GIF, extra: 'x' }), GIF)
    // O KLIPY pede que o endereço fique como ele mandou, com tudo o que vier depois do `?`.
    const inteiro = 'https://static2.klipy.com/ii/a.gif?cid=1a2b&ct=g'
    assert.equal(lerGif({ ...GIF, endereco: inteiro })?.endereco, inteiro)
    for (const endereco of [
      'http://static.klipy.com/a.webp',
      'https://exemplo.com/a.webp',
      'https://static.klipy.com.exemplo.com/a.webp',
      'https://static.klipy.com@exemplo.com/a.webp',
      'https://static.klipy.com:81/a.webp',
      'https://static.klipy.com/a.webp" onerror="x'
    ]) {
      assert.equal(lerGif({ ...GIF, endereco }), null, endereco)
    }
    assert.equal(lerGif({ ...GIF, largura: 0 }), null)
    assert.equal(lerGif('x'), null)
  })

  it('recusa a mensagem vazia e o GIF de outro lugar', async () => {
    for (const corpo of [{}, { texto: '  ' }, { texto: '', imagens: [] }, { gif: { ...GIF, endereco: 'https://exemplo.com/a.gif' } }]) {
      assert.equal((await noCanal(ana, corpo)).status, 400)
    }
  })

  it('leva as imagens quando duas contas viram uma', async () => {
    await naConversa({ imagens: [await ana.guardar()] })
    const idCaio = await caio.id()
    // Caio entra pelo Google, e a Steam de Ana passa para a conta dele.
    await pg.exec(`update public.logins set provedor = 'google' where pessoa = '${idCaio}';
      update public.logins set pessoa = '${idCaio}' where pessoa = '${idAna}'`)
    const donos = await pg.query<{ de: string }>('select de from public.imagens')
    assert.deepEqual(donos.rows, [{ de: idCaio }])
  })

  it('diz aos aplicativos o que dá para enviar', async () => {
    const { imagens, gifs } = (await ana.pedir('GET', '/canal')).corpo
    assert.deepEqual([imagens, gifs], [true, 'chave-do-klipy'])
    const semRecursos = entrar('76561197972611501', semNada)
    const canal = (await semRecursos.pedir('GET', '/canal')).corpo
    assert.deepEqual([canal.imagens, canal.gifs], [false, null])
    assert.equal((await semRecursos.pedir('POST', '/imagens', { imagem: webp(1, 1) })).status, 400)
    const saude = (await (await app.request('/kymera/saude')).json()) as any
    assert.deepEqual([saude.imagens, saude.gifs], [true, true])
  })
})

describe('Supabase Storage', () => {
  it('guarda, assina e apaga com a chave do servidor', async () => {
    const pedidos: { url: string; init: RequestInit }[] = []
    const buscar = (async (url: string, init: RequestInit) => {
      pedidos.push({ url, init })
      return Response.json(url.includes('/sign/') ? [{ path: 'a', signedURL: '/object/sign/imagens/a?token=t' }, { path: 'b', error: 'x' }] : {})
    }) as typeof fetch
    const deposito = criarDeposito({ endereco: 'https://p.supabase.co', segredo: 's' }, buscar)
    await deposito.guardar('a', new Uint8Array([1]), 'image/webp')
    const links = await deposito.assinar(['a', 'b'], 60)
    await deposito.apagar(['a', 'a-previa'])
    assert.deepEqual([...links], [['a', 'https://p.supabase.co/storage/v1/object/sign/imagens/a?token=t']])
    assert.deepEqual(pedidos.map((p) => `${p.init.method} ${p.url.split('/object')[1]}`), ['POST /imagens/a', 'POST /sign/imagens', 'DELETE /imagens'])
    assert.equal((pedidos[0]!.init.headers as any).apikey, 's')
    assert.equal(await deposito.copiar('a', 'denuncias/a'), true)
    assert.deepEqual(JSON.parse(pedidos[3]!.init.body as string), { bucketId: 'imagens', sourceKey: 'a', destinationKey: 'denuncias/a' })
    const semArquivo = (async () => Response.json({ statusCode: '404', error: 'not_found' }, { status: 400 })) as typeof fetch
    assert.equal(await criarDeposito({ endereco: 'https://p.supabase.co', segredo: 's' }, semArquivo).copiar('a', 'b'), false)
    const fora = (async () => new Response('', { status: 500 })) as typeof fetch
    await assert.rejects(criarDeposito({ endereco: 'https://p.supabase.co', segredo: 's' }, fora).copiar('a', 'b'))
    assert.equal((pedidos[0]!.init.headers as any)['Content-Type'], 'image/webp')
    assert.deepEqual(JSON.parse(pedidos[1]!.init.body as string), { expiresIn: 60, paths: ['a', 'b'] })
    assert.deepEqual(JSON.parse(pedidos[2]!.init.body as string), { prefixes: ['a', 'a-previa'] })
  })
})
