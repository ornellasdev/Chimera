import { expect, it, vi } from 'vitest'
import { Protecao } from '../src/main/protecao'

function criar(resposta: unknown = {}) {
  const pedidos: unknown[][] = []
  const aoMudarBloqueios = vi.fn()
  const protecao = new Protecao({
    pedir: async <T>(...pedido: unknown[]) => {
      pedidos.push(pedido)
      return resposta === null ? { ok: false as const, erro: 'Não deu.', status: 400 } : { ok: true as const, dados: resposta as T }
    },
    foto: (pessoa) => `capa://membro/${pessoa}`,
    aoMudarBloqueios
  })
  return { protecao, pedidos, aoMudarBloqueios }
}

it('bloqueia, desbloqueia e busca de novo o que mudou', async () => {
  const { protecao, pedidos, aoMudarBloqueios } = criar()
  expect(await protecao.bloquear('a/b')).toEqual({ ok: true })
  expect(await protecao.desbloquear('a')).toEqual({ ok: true })
  expect(pedidos).toEqual([
    ['PUT', '/bloqueios/a%2Fb'],
    ['DELETE', '/bloqueios/a']
  ])
  expect(aoMudarBloqueios).toHaveBeenCalledTimes(2)
})

it('não busca nada quando o servidor recusa o bloqueio', async () => {
  const { protecao, aoMudarBloqueios } = criar(null)
  expect(await protecao.bloquear('a')).toMatchObject({ ok: false, erro: 'Não deu.' })
  expect(aoMudarBloqueios).not.toHaveBeenCalled()
})

it('envia só os campos da denúncia', async () => {
  const { protecao, pedidos } = criar()
  const denuncia = { tipo: 'canal' as const, alvo: '7', motivo: 'golpe' as const, texto: '' }
  await protecao.denunciar({ ...denuncia, conversa: 'tudo' } as typeof denuncia)
  expect(pedidos).toEqual([['POST', '/denuncias', denuncia]])
})

it('troca o endereço das fotos dos bloqueados', async () => {
  const { protecao } = criar({ bloqueios: [{ id: 'a', nome: 'A', avatar: 'https://f/1' }, { id: 'b', nome: 'B', avatar: null }] })
  const lista = await protecao.bloqueadas()
  expect(lista.ok && lista.pessoas.map((p) => p.avatar)).toEqual(['capa://membro/a', null])
})
