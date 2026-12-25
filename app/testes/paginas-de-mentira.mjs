const IMAGENS = 'https://shared.akamai.steamstatic.com/store_item_assets/'

/** Um desenho no lugar das imagens da Steam, com uma cor por endereço. */
export function desenharImagem(endereco) {
  const cor = [...endereco].reduce((soma, letra) => (soma * 31 + letra.charCodeAt(0)) % 360, 7)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl(${cor} 55% 50%)"/><stop offset="1" stop-color="hsl(${(cor + 60) % 360} 55% 18%)"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g)"/><circle cx="1000" cy="340" r="180" fill="#fff" opacity=".2"/></svg>`
}

const preco = (centavos, cheio = centavos) => ({
  final_price_in_cents: String(centavos),
  original_price_in_cents: String(cheio),
  discount_pct: Math.round((1 - centavos / cheio) * 100)
})
/** Só existem na loja, e não na biblioteca de ninguém. */
const NA_LOJA = { 900: 'Farol do Norte', 901: 'Farol e o Fim do Mundo com um Nome Comprido' }

function item(id, nome) {
  return {
    appid: Number(id),
    success: 1,
    name: NA_LOJA[id] ?? nome ?? 'Farol',
    tagids: [1, 2, 3],
    assets: { asset_url_format: `${id}/\${FILENAME}`, library_capsule: 'capa.jpg', library_hero: 'arte.jpg' },
    basic_info: {
      short_description: 'Um farol, uma ilha e uma noite longa demais.',
      developers: [{ name: 'Estúdio Exemplo' }],
      publishers: [{ name: 'Editora Exemplo' }]
    },
    release: { steam_release_date: 1700000000 },
    reviews: { summary_filtered: { review_count: 1250, percent_positive: 94 } },
    best_purchase_option: { packageid: 1, ...preco(14990) },
    purchase_options: [
      { packageid: 2, is_edition: true, purchase_option_name: 'Farol Edição Completa', ...preco(19990, 24990), active_discounts: [{ discount_end_date: 1800000000 }] },
      { packageid: 1, purchase_option_name: 'Farol', ...preco(14990) }
    ],
    screenshots: {
      all_ages_screenshots: Array.from({ length: 5 }, (_, i) => ({ filename: `${id}/tela${i}.jpg`, ordinal: i })),
      mature_content_screenshots: [{ filename: `${id}/adulta.jpg`, ordinal: 9 }]
    },
    trailers: {
      highlights: [
        { trailer_name: 'Trailer de lançamento', trailer_url_format: `${id}/\${FILENAME}`, screenshot_full: 'trailer.jpg', adaptive_trailers: [{ encoding: 'hls_h264', cdn_path: `${id}/trailer.m3u8` }] }
      ]
    }
  }
}

/** Imita `api.steampowered.com` para tudo o que a página do jogo pede. */
export function responderDaLoja({ pathname, searchParams }, nome) {
  if (pathname.includes('GetTagList')) {
    return { response: { tags: ['Aventura', 'Mistério', 'Mundo aberto'].map((name, i) => ({ tagid: i + 1, name })) } }
  }
  if (pathname.includes('GetGameAchievements')) {
    const achievements = [['Primeira luz', 'Acenda o farol.', '71.4'], ['Maré alta', 'Atravesse a baía.', '12.5'], ['O fim', 'Descubra o segredo.', '3.1']]
      .map(([localized_name, localized_desc, player_percent_unlocked], i) => ({
        localized_name, localized_desc, player_percent_unlocked, icon: 'icone.jpg', hidden: i === 2, archived: false
      }))
    return { response: { achievements } }
  }
  const pedido = JSON.parse(searchParams.get('input_json'))
  if (pathname.includes('SearchSuggestions')) {
    return { response: { store_items: [item('100'), ...Object.keys(NA_LOJA).map((id) => item(id))] } }
  }
  if (pathname.includes('GetAppReviews')) {
    const reviews = [
      ['A ilha parece viva. Cada noite foi diferente da outra.', true, 42],
      ['[spoiler]No fim, o faroleiro era o irmão dela.[/spoiler]', true, 9],
      ['Trava muito no meu computador.', false, 3]
    ].map(([review, voted_up, votes_up], i) => ({
      recommendationid: String(i + 1), review, voted_up, votes_up,
      timestamp_created: 1769947200 - i * 86_400, author: { playtime_at_review: 600 * (i + 1) }
    }))
    const { review_type } = pedido
    return { response: { reviews: reviews.filter((r) => review_type === 0 || r.voted_up === (review_type === 1)), cursor: 'x' } }
  }
  return { response: { store_items: pedido.ids.map(({ appid }) => item(String(appid), nome?.(String(appid)))) } }
}

/** Imita as rotas da página do jogo em `/eu`. Devolve `undefined` para os outros caminhos. */
export function criarPaginas() {
  const autor = (id, nome) => ({ id, nome, avatar: null })
  const analise = (id, quem, mais) => ({
    id, autor: quem, minha: false, recomenda: true, spoiler: false, segundos: 669_600, em: '2026-12-20T12:00:00.000Z', uteis: 42, util: false, ...mais
  })
  let analises = [
    analise(1, autor('bia', 'Bia'), { texto: 'Descobri uma caverna inteira seguindo uma trilha que quase ignorei. A exploração é o ponto alto.' }),
    analise(2, autor('caio', 'Caio'), { texto: 'O faroleiro nunca existiu.', spoiler: true, uteis: 5, segundos: null }),
    analise(3, autor('davi', 'Davi'), { texto: 'O mundo é lindo, mas senti falta de um diário de missões.', recomenda: false, uteis: 18, segundos: 86_400 })
  ]
  let alertas = []
  const mods = ['Mapa em português', 'Noites mais longas', 'Lampião infinito', 'Som do mar'].map((nome, i) => ({
    id: String(i + 1), nome, resumo: 'Um mod de exemplo.', imagem: `${IMAGENS}mod${i}.jpg`, inscritos: 12_400 - i * 900
  }))
  return (metodo, caminho, busca, corpo) => {
    if (caminho === '/alertas') return { alertas }
    const [, grupo, id, acao] = caminho.split('/')
    if (grupo === 'analises') {
      if (metodo === 'DELETE') analises = analises.filter((a) => String(a.id) !== id)
      const votada = analises.find((a) => String(a.id) === id)
      if (acao === 'voto' && votada && votada.util !== corpo.util) {
        votada.util = corpo.util
        votada.uteis += corpo.util ? 1 : -1
      }
      return { ok: true }
    }
    if (grupo !== 'jogos' || !acao) return undefined
    if (acao === 'analises') {
      const minha = analises.find((a) => a.minha) ?? null
      const recomenda = busca.get('recomenda')
      return {
        total: analises.length,
        recomendam: analises.filter((a) => a.recomenda).length,
        minha,
        analises: analises
          .filter((a) => !a.minha && (!recomenda || a.recomenda === (recomenda === 'sim')))
          .sort((a, b) => b.uteis - a.uteis)
      }
    }
    if (acao === 'analise') {
      analises = analises.filter((a) => !a.minha)
      analises.push(analise(9, autor('ana', 'Ana'), { ...corpo, minha: true, uteis: 0, em: new Date().toISOString() }))
      return { ok: true }
    }
    if (acao === 'alerta') {
      alertas = alertas.filter((a) => a.jogo !== id)
      if (metodo === 'PUT') alertas.push({ jogo: id, centavos: corpo.centavos })
      return { ok: true }
    }
    if (acao === 'precos') {
      return {
        ofertas: [
          { loja: 'GG.deals', centavos: 13990, cheio: 13990, desconto: 0, moeda: 'BRL', endereco: 'https://gg.deals/game/farol/' }
        ]
      }
    }
    if (acao === 'mods') {
      const termo = (busca.get('busca') ?? '').toLowerCase()
      const achados = mods.filter((m) => m.nome.toLowerCase().includes(termo))
      return { total: achados.length, mods: achados }
    }
    return undefined
  }
}
