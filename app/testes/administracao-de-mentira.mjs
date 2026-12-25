const PONTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkmN9QDwAEOQHmYwYpWQAAAABJRU5ErkJggg=='

/** Imita as rotas de `/eu/admin`, com a Ana administrando. Devolve `undefined` para os outros caminhos. */
export function criarAdministracao() {
  const pessoa = (id, nome, mais) => ({
    id, nome, avatar: null, codigo: `${id.toUpperCase().padEnd(4, 'X')}2345`, criadaEm: '2026-12-01T12:00:00.000Z',
    administra: false, suspensa: false, assinatura: null, verificacao: null, seloPausado: null, logins: ['steam'], ...mais
  })
  let pessoas = [
    pessoa('ana', 'Ana', { administra: true, assinatura: { plano: 'pro', ate: null } }),
    pessoa('bia', 'Bia', { logins: ['steam', 'google'] }),
    pessoa('caio', 'Caio dos Santos Pereira de Albuquerque', { suspensa: true, seloPausado: { verificacao: 'criador', nome: 'Caio Joga' } })
  ]
  let servidores = [
    { id: 'farol', nome: 'Taverna do Farol', simbolo: 'gato', cor: 'roxo', criadoEm: '2026-12-02T12:00:00.000Z', dono: 'Bia', pessoas: 2, oficial: false, seloPausado: null }
  ]
  let membros = [
    { id: 'bia', nome: 'Bia', avatar: null, papel: 'dono' },
    { id: 'caio', nome: 'Caio', avatar: null, papel: 'membro' }
  ]
  const denuncia = (id, mais) => ({
    id, tipo: 'canal', motivo: 'assedio', texto: '', criadaEm: '2026-12-20T18:30:00.000Z', aberta: true,
    copia: { nome: 'Caio', texto: 'Some daqui, ninguém te quer neste servidor.', gif: null, imagens: 1, em: '2026-12-20T18:12:00.000Z', canal: 'geral', servidor: 'Taverna do Farol' },
    de: { id: 'bia', nome: 'Bia', avatar: null },
    acusada: { id: 'caio', nome: 'Caio', avatar: null, suspensa: false, suspensaAte: null },
    decisao: null, dias: null, explicacao: null, laudo: null, decididaEm: null, contestacao: null, contestadaPor: null, mesmoAlvo: 1, jaPunida: 2,
    ...mais
  })
  const denuncias = [
    denuncia('1', { texto: 'Ele manda isso toda vez que eu entro.' }),
    denuncia('2', { tipo: 'pessoa', motivo: 'crime', copia: { nome: 'Caio', texto: 'Vendo contas.' }, mesmoAlvo: 0, jaPunida: 0 })
  ]
  const temSelo = (p) => p.verificacao !== null || p.seloPausado !== null
  return (metodo, caminho, busca, corpo, soComSelo, decididas) => {
    if (!caminho.startsWith('/admin/')) return undefined
    const [, , grupo, id, acao, outro] = caminho.split('/')
    const tem = (texto) => texto.toLowerCase().includes((busca ?? '').toLowerCase())
    if (grupo === 'resumo') {
      return {
        pessoas: pessoas.length,
        servidores: servidores.length,
        assinantes: pessoas.filter((p) => p.assinatura && !p.administra).length,
        suspensas: pessoas.filter((p) => p.suspensa).length,
        verificadas: pessoas.filter(temSelo).length + servidores.filter((s) => s.oficial).length,
        denuncias: denuncias.filter((d) => d.aberta).length
      }
    }
    if (grupo === 'denuncias') {
      const achada = denuncias.find((d) => d.id === id)
      if (!id) {
        const achadas = denuncias.filter((d) => d.aberta !== decididas)
        return { total: achadas.length, denuncias: achadas }
      }
      if (metodo === 'GET') return { denuncia: { ...achada, foto: null, imagens: achada.copia.imagens ? [{ id: 'i', largura: 40, altura: 40, endereco: PONTO }] : [] } }
      Object.assign(achada, { aberta: false, decididaEm: new Date().toISOString(), dias: null, laudo: null, ...corpo })
      return { ok: true }
    }
    if (grupo === 'pessoas') {
      const achada = pessoas.find((p) => p.id === id)
      if (!id) {
        const achadas = pessoas.filter((p) => tem(p.nome) && (!soComSelo || temSelo(p)))
        return { total: achadas.length, pessoas: achadas }
      }
      if (metodo === 'DELETE') pessoas = pessoas.filter((p) => p !== achada)
      if (acao === 'selo') Object.assign(achada, { verificacao: corpo.verificacao, seloPausado: null })
      if (acao === 'suspensao') achada.suspensa = corpo.suspensa
      if (acao === 'assinatura') {
        const ate = corpo.dias && new Date(Date.now() + corpo.dias * 86_400_000).toISOString()
        achada.assinatura = corpo.plano && { plano: corpo.plano, ate }
      }
      return { ok: true }
    }
    if (!id) {
      const achados = servidores.filter((s) => (tem(s.nome) || tem(s.dono)) && (!soComSelo || s.oficial))
      return { total: achados.length, servidores: achados }
    }
    if (metodo === 'GET') return { membros }
    if (acao === 'selo') servidores[0].oficial = corpo.oficial
    else if (acao === 'dono') {
      membros = membros.map((m) => ({ ...m, papel: m.id === corpo.pessoa ? 'dono' : 'moderador' }))
      servidores[0].dono = membros.find((m) => m.papel === 'dono').nome
    } else if (outro) {
      membros = membros.filter((m) => m.id !== outro)
      servidores[0].pessoas--
    } else servidores = []
    return { ok: true }
  }
}
