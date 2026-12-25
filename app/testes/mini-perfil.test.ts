import { describe, expect, it } from 'vitest'
import type { AmigosNaTela, ContaNaTela, JogoNaTela, MembroNaTela } from '../src/compartilhado/api'
import { meuJogo, resumirPessoa } from '../src/renderer/src/miniPerfil'

const musica = { nome: 'Maré alta', artista: 'Os Faróis', faixa: null }
const conta = { id: 'ana', nome: 'Ana', avatar: null, verificacao: null, descricao: 'Coop à noite.' } as ContaNaTela
const bia = { id: 'bia', nome: 'Bia', avatar: null }
const amigos = (mudancas: Partial<AmigosNaTela> = {}): AmigosNaTela => ({
  situacao: 'pronta',
  modo: 'visivel',
  musica: { mostrar: true, tocando: musica, escondida: false },
  codigo: '',
  amigos: [{ ...bia, estado: 'online', jogo: { nome: 'Farol', capa: null }, musica, descricao: 'Só história.' }],
  recebidos: [],
  enviados: [],
  ...mudancas
})
const jogo = { nome: 'Farol', capa: null }

describe('mini perfil', () => {
  it('mostra o jogo, a música e a descrição da própria pessoa', () => {
    expect(resumirPessoa({ ...bia, id: 'ana' }, undefined, { conta, jogo, amigos: amigos() })).toMatchObject({
      pessoa: { nome: 'Ana' }, estado: 'online', jogo, musica, descricao: 'Coop à noite.', aviso: null
    })
  })

  it('conta à própria pessoa o que os amigos não veem', () => {
    const ver = (modo: AmigosNaTela['modo'], aberto: typeof jogo | null) =>
      resumirPessoa({ ...bia, id: 'ana' }, undefined, { conta, jogo: aberto, amigos: amigos({ modo }) })
    expect(ver('invisivel', jogo)).toMatchObject({ estado: 'offline', aviso: expect.stringContaining('invisível') })
    expect(ver('sem-jogo', jogo).aviso).toContain('escondido')
    expect(ver('sem-jogo', null).aviso).toBeNull()
  })

  it('mostra tudo de um amigo, mesmo aberto pela lista de um servidor', () => {
    const membro: MembroNaTela = { ...bia, papel: 'membro', eu: false, estado: 'ausente', jogo: null }
    expect(resumirPessoa(bia, membro, { conta, jogo: null, amigos: amigos() })).toMatchObject({
      estado: 'online', jogo: { nome: 'Farol' }, musica, descricao: 'Só história.', aviso: null
    })
  })

  it('não mostra música nem descrição de quem não é amigo', () => {
    const membro: MembroNaTela = { ...bia, papel: 'membro', eu: false, estado: 'online', jogo }
    const ver = (m?: MembroNaTela) => resumirPessoa(bia, m, { conta, jogo: null, amigos: amigos({ amigos: [] }) })
    expect(ver(membro)).toMatchObject({ estado: 'online', jogo, musica: null, descricao: '', aviso: expect.stringContaining('amigos') })
    expect(ver()).toMatchObject({ jogo: null, musica: null, descricao: '' })
    expect(ver().estado).toBeUndefined()
    expect(ver({ ...membro, bloqueada: true })).toMatchObject({ jogo: null, aviso: 'Bloqueado por você.' })
  })

  it('usa o jogo aberto da biblioteca e, sem ele, o do RetroAchievements', () => {
    const jogos = [{ nome: 'Farol', capa: 'capa:x', rodando: true }] as JogoNaTela[]
    expect(meuJogo(jogos, 'Outro')).toEqual({ nome: 'Farol', capa: 'capa:x' })
    expect(meuJogo([], 'Outro')).toEqual({ nome: 'Outro', capa: null })
    expect(meuJogo([], undefined)).toBeNull()
  })
})
