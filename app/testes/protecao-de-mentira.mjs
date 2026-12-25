/** Imita os bloqueios e as denúncias da Ana. Devolve `undefined` para os outros caminhos. */
export function criarProtecao() {
  const bloqueados = new Map()
  const recebidas = []
  const denuncias = [
    {
      id: 'd1', papel: 'denunciante', tipo: 'canal', motivo: 'golpe', quando: '2026-12-20T12:00:00.000Z', emAnalise: false, decisao: 'suspender',
      dias: 7, explicacao: 'O link leva a uma página que rouba senhas.', nova: false, podeContestar: true, contestada: false,
      trecho: 'Ganhe skins grátis neste link', nome: 'Davi'
    }
  ]
  const responder = (metodo, caminho, corpo) => {
    const [area, id, acao] = caminho.split('/').slice(1)
    if (area === 'bloqueios') {
      if (metodo === 'GET') return { bloqueios: [...bloqueados.values()] }
      if (metodo === 'DELETE') bloqueados.delete(id)
      else bloqueados.set(id, { id, nome: id[0].toUpperCase() + id.slice(1), avatar: null, verificacao: null })
      return { ok: true }
    }
    if (area !== 'denuncias') return undefined
    if (metodo === 'GET') return { denuncias }
    if (id === 'vistas') for (const d of denuncias) d.nova = false
    else if (acao === 'contestacao') {
      Object.assign(denuncias.find((d) => d.id === id), { emAnalise: true, podeContestar: false, contestada: true })
    } else {
      recebidas.push(corpo)
      denuncias.unshift({
        id: `d${denuncias.length + 1}`, papel: 'denunciante', tipo: corpo.tipo, motivo: corpo.motivo, quando: new Date().toISOString(),
        emAnalise: true, decisao: null, dias: null, explicacao: null, nova: false, podeContestar: false, contestada: false, trecho: '', nome: 'Caio'
      })
    }
    return { ok: true, id: denuncias[0].id }
  }
  return Object.assign(responder, { bloqueou: (id) => bloqueados.has(id), recebidas })
}
