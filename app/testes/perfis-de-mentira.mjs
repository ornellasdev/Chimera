/**
 * Imita o perfil completo de um amigo, com textos longos, e o que a própria pessoa esconde. Os outros amigos ainda
 * não enviaram nada.
 */
export function criarPerfis(amigo) {
  const cheio = {
    fundo: null,
    resumo: {
      nivel: { numero: 34, feito: 120, meta: 364 },
      horas: 1234,
      jogos: 321,
      conquistas: { feitas: 2345, platinas: 12 },
      jogados: [
        { nome: 'Farol', appId: '100', segundos: 1_440_000 },
        { nome: 'Crônicas do Vale Esquecido: Edição Definitiva de Aniversário', appId: null, segundos: 540_000 },
        { nome: 'Neblina', appId: '700', segundos: 360_000 },
        { nome: 'Orvalho', appId: '701', segundos: 36_000 },
        { nome: 'Pedra', appId: '702', segundos: 3600 },
        { nome: 'Quilha', appId: '703', segundos: 1500 }
      ],
      vitrine: [
        { nome: 'Terminar o jogo sem perder nenhuma vida e sem salvar', jogo: 'Farol', icone: '100/icone.jpg', raridade: 0.3 },
        { nome: 'Última volta', jogo: 'Sonic', icone: 'Badge/123.png', raridade: 2.1 },
        { nome: 'Primeira noite', jogo: 'Neblina', icone: null, raridade: null }
      ]
    }
  }
  let escondidas = []
  const responder = (metodo, caminho, corpo) => {
    if (caminho === '/resumo') {
      if (metodo === 'GET') return { escondidas }
      responder.enviados.push(corpo)
      return { ok: true }
    }
    if (caminho === '/resumo/escondidas') {
      escondidas = corpo.escondidas
      return { ok: true }
    }
    const pedido = /^\/amigos\/([^/]+)\/perfil$/.exec(caminho)?.[1]
    if (!pedido) return null
    return pedido === amigo ? responder.doAmigo : { fundo: null, resumo: null }
  }
  /** O que o servidor entrega do amigo. O teste troca para esconder partes. */
  return Object.assign(responder, { enviados: [], cheio, doAmigo: cheio })
}
