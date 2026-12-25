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
  const temSelo = (p) => p.verificacao !== null || p.seloPausado !== null
  return (metodo, caminho, busca, corpo, soComSelo) => {
    if (!caminho.startsWith('/admin/')) return undefined
    const [, , grupo, id, acao, outro] = caminho.split('/')
    const tem = (texto) => texto.toLowerCase().includes((busca ?? '').toLowerCase())
    if (grupo === 'resumo') {
      return {
        pessoas: pessoas.length,
        servidores: servidores.length,
        assinantes: pessoas.filter((p) => p.assinatura && !p.administra).length,
        suspensas: pessoas.filter((p) => p.suspensa).length,
        verificadas: pessoas.filter(temSelo).length + servidores.filter((s) => s.oficial).length
      }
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
