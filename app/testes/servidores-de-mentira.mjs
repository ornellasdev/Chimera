const pessoa = (id, nome, papel) => ({ id, nome, avatar: null, papel })

/** Imita os servidores com canais. A Ana é dona do que cria e membro da Taverna, que entra por convite. */
export function criarServidores(ana) {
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
      membros: [bia, { ...eu, papel: 'membro' }, caio],
      canais: [novoCanal('geral', mensagens), novoCanal('dicas')]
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
      novas: mensagens.filter((m) => !m.minha && m.id > lida).length,
      ultima: mensagens.at(-1)?.id ?? 0
    }))
  })

  /** Devolve a resposta, ou nada se o caminho não for dos servidores. */
  return (metodo, caminho, corpo) => {
    const [area, id, parte, item] = caminho.split('/').slice(1)
    if (area === 'convites') return corpo.convite === 'TAVE-2345' ? entrar() : { erro: 'Esse convite não existe.' }
    if (area === 'servidores' && !id) {
      if (metodo === 'GET') return { eu: ana, servidores: servidores.map((s) => ({ ...naLista(s), avisos: `avisos-${s.id}` })) }
      const novo = { id: `s${proximo++}`, ...corpo, convite: null, membros: [eu, caio], canais: [novoCanal('geral')] }
      servidores.push(novo)
      return { id: novo.id }
    }
    if (area === 'servidores') {
      const servidor = servidores.find((s) => s.id === id)
      if (!parte && metodo === 'PUT') Object.assign(servidor, corpo)
      if (metodo === 'DELETE' && (!parte || item === 'eu')) servidores.splice(servidores.indexOf(servidor), 1)
      if (parte === 'convite') {
        if (metodo !== 'GET') servidor.convite = metodo === 'POST' ? 'NOVO2345' : null
        return { convite: servidor.convite }
      }
      if (parte === 'canais') {
        servidor.canais.push(novoCanal(corpo.nome))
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
}
