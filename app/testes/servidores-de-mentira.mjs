const pessoa = (id, nome, papel) => ({ id, nome, avatar: null, papel })

/** Imita os servidores com canais. A Ana é dona do que cria e membro da Taverna, que entra por convite. */
export function criarServidores(ana) {
  /** O aparelho do Caio. Sem ele, as chamadas ficam desligadas. */
  let estudio = null
  let avisar
  /** Quem está nas chamadas. O Caio já está na sala da Taverna, transmitindo a tela. */
  const naVoz = (id, nome, mais) => ({ id, nome, avatar: null, mudo: false, surdo: false, tela: false, entrou: 1, ...mais })
  const sala = [naVoz('caio', 'Caio', { tela: true })]
  let quando = 1
  let minha = null
  const servidores = []
  let proximo = 1
  const novoCanal = (nome, mensagens = []) => ({ id: proximo++, tipo: 'texto', nome, mensagens, lida: 0 })
  const mensagem = (autor, texto) => ({
    id: proximo++,
    minha: autor.id === ana,
    texto,
    em: '2026-02-01T12:00:00.000Z',
    autor: { id: autor.id, nome: autor.nome, avatar: null }
  })
  const eu = pessoa(ana, 'Ana', 'dono')
  const bia = pessoa('bia', 'Bia', 'dono')
  const caio = pessoa('caio', 'Caio', 'membro')
  const entrar = () => {
    const mensagens = [mensagem(bia, 'Bem-vinda!'), mensagem(bia, 'Hoje tem farol às 21h.'), mensagem(caio, 'Vou levar a lanterna.')]
    servidores.push({
      id: 'taverna',
      nome: 'Taverna do Farol',
      simbolo: 'gato',
      cor: 'roxo',
      convite: 'TAVE2345',
      links: [],
      membros: [bia, { ...eu, papel: 'membro' }, caio],
      canais: [novoCanal('geral', mensagens), novoCanal('dicas'), { ...novoCanal('Sala da galera'), tipo: 'voz' }]
    })
    return { id: 'taverna' }
  }
  const naLista = ({ id, nome, simbolo, cor, membros, canais }) => ({
    id,
    nome,
    simbolo,
    cor,
    papel: membros.find((m) => m.id === ana).papel,
    canais: canais.map(({ mensagens, lida, ...canal }) => ({
      ...canal,
      ...(canal.tipo === 'voz' && { pessoas: sala, quando }),
      novas: mensagens.filter((m) => !m.minha && m.id > lida).length,
      ultima: mensagens.at(-1)?.id ?? 0
    }))
  })

  const naSala = () => ({ pessoas: minha ? [...(minha.amigo ? [naVoz('bia', 'Bia', { tela: true })] : sala), minha.pessoa] : sala, quando: ++quando })
  const voz = async (metodo, acao, corpo) => {
    if (acao === 'entrar') {
      if (corpo.oculto) return { erro: 'O Kymera ainda não consegue ocultar o seu IP.' }
      minha = { amigo: corpo.amigo, pessoa: naVoz(ana, 'Ana', { mudo: corpo.mudo, surdo: corpo.surdo, entrou: quando + 10 }) }
      return { bilhete: 'bilhete', rele: null, ...naSala() }
    }
    if (!acao) {
      if (metodo === 'PUT') Object.assign(minha.pessoa, { mudo: corpo.mudo, surdo: corpo.surdo, tela: corpo.tela })
      else minha = null
      return naSala()
    }
    // O Caio está na sala há mais tempo, então é a Ana quem chama.
    const { para, entrou, vez, sdp } = corpo
    const resposta = await estudio.pedir('oferta', { sdp })
    avisar({ tipo: 'sinal', de: para, entrou, para: minha.pessoa.entrou, sinal: 'resposta', vez, sdp: resposta })
    return { entregue: true }
  }

  const SEM_CONVITE = { erro: 'Esse convite não existe, venceu ou foi cancelado. Peça outro.' }
  const espiar = (codigo) => {
    const dentro = servidores.find((s) => s.convite === codigo || s.links.some((l) => l.codigo === codigo))
    if (!dentro && codigo !== 'TAVE2345') return SEM_CONVITE
    const { id, nome, simbolo, cor, membros } = dentro ?? { id: 'taverna', nome: 'Taverna do Farol', simbolo: 'gato', cor: 'roxo', membros: [bia, caio] }
    const venceEm = dentro?.links.find((l) => l.codigo === codigo)?.venceEm ?? null
    return { convite: { id, nome, simbolo, cor, pessoas: membros.length, venceEm, dentro: dentro !== undefined } }
  }

  /** Devolve a resposta, ou nada se o caminho não for dos servidores. */
  const responder = (metodo, caminho, corpo) => {
    const [area, id, parte, item] = caminho.split('/').slice(1)
    if (area === 'voz') return voz(metodo, id, corpo)
    if (area === 'convites' && metodo === 'GET') return espiar(id)
    if (area === 'convites') return corpo.convite === 'TAVE2345' ? entrar() : SEM_CONVITE
    if (area === 'servidores' && !id) {
      if (metodo === 'GET') return { eu: ana, voz: estudio !== null, chamadas: [], servidores: servidores.map((s) => ({ ...naLista(s), avisos: `avisos-${s.id}` })) }
      const novo = { id: `s${proximo++}`, ...corpo, convite: null, links: [], membros: [eu, caio], canais: [novoCanal('geral')] }
      servidores.push(novo)
      return { id: novo.id }
    }
    if (area === 'servidores') {
      const servidor = servidores.find((s) => s.id === id)
      if (!parte && metodo === 'PUT') Object.assign(servidor, corpo)
      if (metodo === 'DELETE' && (!parte || item === 'eu')) servidores.splice(servidores.indexOf(servidor), 1)
      if (parte === 'convite') {
        if (metodo !== 'GET') servidor.convite = metodo === 'POST' ? 'NOVO2345' : null
        return { convite: servidor.convite, links: servidor.links }
      }
      if (parte === 'links') {
        if (metodo === 'DELETE') servidor.links = servidor.links.filter((l) => l.codigo !== item)
        else {
          const venceEm = new Date(Date.now() + corpo.horas * 3_600_000).toISOString()
          servidor.links.push({ codigo: `NOVO234${servidor.links.length + 5}`, venceEm, para: corpo.para ? 'Bia' : null })
        }
        return servidor.links.at(-1) ?? { ok: true }
      }
      if (parte === 'canais') {
        servidor.canais.push({ ...novoCanal(corpo.nome), tipo: corpo.tipo })
        return { id: servidor.canais.at(-1).id }
      }
      if (parte === 'membros' && metodo === 'GET') return { membros: servidor.membros }
      if (parte === 'membros') {
        servidor.membros = servidor.membros
          .filter((m) => metodo !== 'DELETE' || m.id !== item)
          .map((m) => (metodo === 'PUT' && m.id === item ? { ...m, ...corpo } : m))
      }
      return { ok: true }
    }
    if (area !== 'canais') return undefined
    const servidor = servidores.find((s) => s.canais.some((c) => c.id === Number(id)))
    const canal = servidor.canais.find((c) => c.id === Number(id))
    if (parte === 'lida') canal.lida = corpo.ate
    else if (parte === 'mensagens') {
      if (metodo === 'GET') return { mensagens: canal.mensagens }
      if (metodo === 'DELETE') canal.mensagens = canal.mensagens.filter((m) => m.id !== Number(item))
      else {
        canal.mensagens.push(mensagem(eu, corpo.texto))
        return { id: canal.mensagens.at(-1).id }
      }
    } else if (metodo === 'PUT') canal.nome = corpo.nome
    else servidor.canais = servidor.canais.filter((c) => c !== canal)
    return { ok: true }
  }
  return Object.assign(responder, { ligarVoz: (novo, aoAvisar) => void ([estudio, avisar] = [novo, aoAvisar]) })
}
