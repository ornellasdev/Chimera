import { expect, it } from 'vitest'
import { Administracao } from '../src/main/administracao'

it('pede ao servidor e mostra a recusa dele', async () => {
  const pedidos: unknown[][] = []
  const recusa = { ok: false as const, erro: 'Só quem administra o Kymera pode fazer isso.', status: 403 }
  const administracao = new Administracao({
    pedir: async (...pedido) => {
      pedidos.push(pedido)
      return recusa
    }
  })
  expect(await administracao.pessoas('Zé & cia', false)).toEqual(recusa)
  expect(await administracao.assinar('a/b', 'plus', null)).toEqual(recusa)
  expect(await administracao.apagarServidor('s')).toEqual(recusa)
  expect(await administracao.servidores('', true)).toEqual(recusa)
  expect(await administracao.verificar('a', 'Ana', 'criador')).toEqual(recusa)
  expect(await administracao.oficializar('s', 'Farol', true)).toEqual(recusa)
  expect(pedidos).toEqual([
    ['GET', '/admin/pessoas?busca=Z%C3%A9%20%26%20cia'],
    ['PUT', '/admin/pessoas/a%2Fb/assinatura', { plano: 'plus', dias: null }],
    ['DELETE', '/admin/servidores/s'],
    ['GET', '/admin/servidores?busca=&selo=1'],
    ['PUT', '/admin/pessoas/a/selo', { nome: 'Ana', verificacao: 'criador' }],
    ['PUT', '/admin/servidores/s/selo', { nome: 'Farol', oficial: true }]
  ])
})

it('troca o endereço das fotos, que a interface não abre sozinha', async () => {
  const administracao = new Administracao({
    pedir: async <T>() => ({ ok: true as const, dados: { total: 2, pessoas: [{ id: 'a', avatar: 'https://f/1' }, { id: 'b', avatar: null }] } as T }),
    foto: (pessoa) => `capa://membro/${pessoa}`
  })
  const resultado = await administracao.pessoas('', false)
  expect(resultado.ok && resultado.pessoas.map((p) => p.avatar)).toEqual(['capa://membro/a', null])
})
