import { describe, expect, it } from 'vitest'
import type { JogoNaTela } from '../src/compartilhado/api'
import { enderecoDoIconeDoPerfil, PerfisDosAmigos } from '../src/main/perfis'
import type { ConquistaComJogo } from '../src/renderer/src/colecao'
import { caminhoDoIcone, resumirPerfil } from '../src/renderer/src/perfilDoAmigo'

const jogo = (id: string, segundosJogados: number, mais: Partial<JogoNaTela> = {}): JogoNaTela => ({
  id, origem: 'steam', nome: id, segundosJogados, ultimaVez: null, adicionadoEm: '', rodando: false, instalado: true,
  capa: null, arte: null, favorito: false, conquistas: null, ...mais
})

const montar = (dados: unknown, celular = false) => {
  const pedidos: unknown[][] = []
  const perfis = new PerfisDosAmigos({
    pedir: async (...pedido: unknown[]) => {
      pedidos.push(pedido)
      return { ok: true, dados } as any
    },
    imagens: (appId) => ({ capa: `capa/${appId}`, arte: `arte/${appId}` }),
    icone: (caminho) => `icone/${caminho}`,
    celular
  })
  return { perfis, pedidos }
}

describe('resumo do próprio perfil', () => {
  it('leva os números, os mais jogados e a vitrine, sem endereços do aparelho', () => {
    const colecao = [
      { nome: 'Rara', jogo: { id: 'steam:1', nome: 'Um', capa: 'x' }, icone: 'kymera-capa://feita/1/a1.jpg', raridade: 2, descricao: null, feitaEm: null }
    ] as ConquistaComJogo[]
    const jogos = [
      jogo('steam:1', 7300, { conquistas: { feitas: 2, total: 2 } }),
      jogo('a', 9000, { origem: 'manual', nome: 'De fora' }),
      jogo('steam:3', 0),
      jogo('steam:4', 130)
    ]
    expect(resumirPerfil(jogos, [], colecao)).toEqual({
      nivel: { numero: 6, feito: 20, meta: 140 },
      horas: 4,
      jogos: 4,
      conquistas: { feitas: 2, platinas: 1 },
      jogados: [
        { nome: 'De fora', appId: null, segundos: 7200 },
        { nome: 'steam:1', appId: '1', segundos: 7200 },
        { nome: 'steam:4', appId: '4', segundos: 120 }
      ],
      vitrine: [{ nome: 'Rara', jogo: 'Um', icone: '1/a1.jpg', raridade: 2 }]
    })
  })

  it('reconhece o ícone em cada endereço que o aplicativo usa', () => {
    expect(caminhoDoIcone('https://shared.akamai.steamstatic.com/community_assets/images/apps/10/ab.jpg?t=1')).toBe('10/ab.jpg')
    expect(caminhoDoIcone(`kymera-capa://loja/${encodeURIComponent('https://x.steamstatic.com/images/apps/10/ab.jpg')}`)).toBe('10/ab.jpg')
    expect(caminhoDoIcone('kymera-capa://retro/Badge/123.png')).toBe('Badge/123.png')
    expect(caminhoDoIcone('https://exemplo.com/qualquer')).toBeNull()
    expect(caminhoDoIcone(null)).toBeNull()
  })
})

describe('perfil de um amigo', () => {
  it('troca os números dos jogos por imagens e usa a capa escolhida', async () => {
    const { perfis, pedidos } = montar({
      fundo: 'steam:9',
      resumo: { horas: 3, jogados: [{ nome: 'A', appId: '1', segundos: 60 }, { nome: 'B', appId: null }], vitrine: [{ nome: 'C', jogo: 'A', icone: '1/a.jpg', raridade: null }] }
    })
    expect(await perfis.ver('bia')).toEqual({
      ok: true,
      perfil: {
        capa: { capa: 'capa/9', arte: 'arte/9' },
        resumo: { horas: 3, jogados: [{ nome: 'A', segundos: 60, capa: 'capa/1' }, { nome: 'B', capa: null }], vitrine: [{ nome: 'C', jogo: 'A', icone: 'icone/1/a.jpg', raridade: null }] }
      }
    })
    expect(pedidos).toEqual([['GET', '/amigos/bia/perfil']])
  })

  it('aguenta um amigo que esconde tudo ou que ainda não enviou nada', async () => {
    expect(await montar({ fundo: null, resumo: {} }).perfis.ver('a')).toStrictEqual({ ok: true, perfil: { capa: null, resumo: {} } })
    expect(await montar({ fundo: null, resumo: null }).perfis.ver('a')).toEqual({ ok: true, perfil: { capa: null, resumo: null } })
  })

  it('conta ao servidor quando o resumo é do celular', async () => {
    const { perfis, pedidos } = montar({}, true)
    await perfis.publicar({} as any)
    expect(pedidos[0]).toEqual(['PUT', '/resumo', { resumo: {}, celular: true }])
  })

  it('só monta endereços da Steam e do RetroAchievements', () => {
    expect(enderecoDoIconeDoPerfil('10/ab.jpg')).toMatch(/steamstatic\.com\/.*\/10\/ab\.jpg$/)
    expect(enderecoDoIconeDoPerfil('Badge/1.png')).toMatch(/retroachievements\.org\/Badge\/1\.png$/)
    for (const ruim of ['../x', '10/../a.jpg', 'https://a.b/c.png', 'Badge/../x.png', '10/a.svg']) expect(enderecoDoIconeDoPerfil(ruim)).toBeNull()
  })
})
