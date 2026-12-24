const SUMIU = { erro: 'Essa partida foi cancelada, já passou ou não é para você.' }

/**
 * Imita as partidas e os jogos em comum. A Bia chamou a Ana para uma, e só ela compartilha os jogos.
 * `mandar` recebe o texto do convite e para onde ele vai.
 */
export function criarPartidas(ana, mandar, idDaBia = 'bia') {
  const eu = { id: ana, nome: 'Ana', avatar: null }
  const bia = { id: idDaBia, nome: 'Bia', avatar: null }
  const base = { vagas: 2, lembrar: true, servidor: null, voz: null }
  let partidas = [
    {
      ...base,
      codigo: 'MARE2345',
      nome: 'Noite na praia',
      jogo: { nome: 'Maré', appId: '600' },
      quando: new Date(Date.now() + 26 * 3_600_000).toISOString(),
      dono: bia,
      pessoas: [bia]
    }
  ]
  const dela = ['Farol', 'Maré', 'Neblina']
  let partilha = { com: null, jogos: [] }
  const naTela = ({ dono, ...p }) => ({
    ...p,
    dono: dono.nome,
    minha: dono.id === ana,
    vai: p.pessoas.some((q) => q.id === ana)
  })

  /** Devolve a resposta, ou nada se o caminho não for das partidas. */
  const responder = async (metodo, caminho, corpo) => {
    const [area, codigo] = caminho.split('/').slice(1)
    if (area === 'partilha') {
      if (metodo === 'GET') return { com: partilha.com, ocultos: partilha.jogos.filter((j) => j.oculto).map((j) => j.nome) }
      if (codigo) return { ligada: partilha.com !== null }
      partilha = { com: corpo.com, jogos: corpo.jogos }
      return { ok: true }
    }
    if (area === 'comuns') {
      const jogos = partilha.jogos.filter((j) => !j.oculto && dela.includes(j.nome)).map(({ nome, appId }) => ({ nome, appId }))
      return { faltam: corpo.pessoas.filter((p) => p !== idDaBia), jogos: corpo.pessoas.includes(idDaBia) ? jogos : [] }
    }
    if (area !== 'partidas') return undefined
    if (!codigo && metodo === 'GET') return { partidas: partidas.map(naTela) }
    if (!codigo) {
      // O único canal que recebe partidas nos testes é da Taverna.
      const servidor = corpo.canal === null ? null : 'taverna'
      const nova = { ...base, ...corpo, codigo: `NOVA${1000 + partidas.length}`, servidor, voz: null, dono: eu, pessoas: [eu] }
      await mandar(`Bora jogar ${nova.jogo.nome}? ${nova.nome}: https://kymera.ornsoft.com.br/partida/${nova.codigo}`, corpo)
      partidas.push(nova)
      return { codigo: nova.codigo }
    }
    const partida = partidas.find((p) => p.codigo === codigo)
    if (!partida) return SUMIU
    if (metodo === 'DELETE') partidas = partidas.filter((p) => p !== partida)
    if (metodo === 'PUT') partida.pessoas = [...partida.pessoas.filter((p) => p.id !== ana), ...(corpo.vai ? [eu] : [])]
    return { partida: naTela(partida) }
  }
  return Object.assign(responder, {
    /** O que o servidor guardou da escolha da Ana. */
    partilha: () => partilha
  })
}
