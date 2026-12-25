import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { definirIdioma, idioma, idiomaDoSistema, localidade, t } from '../src/compartilhado/idioma'
import { traduzirErros, traduzirMensagem } from '../src/compartilhado/mensagens'
import { carregarIdioma, mudarIdioma } from '../src/main/idioma'

afterEach(() => definirIdioma('pt'))

const novaPasta = () => mkdtempSync(join(tmpdir(), 'kymera-idioma-'))

it('escreve no idioma escolhido, com os valores no lugar', () => {
  expect(t('Ver partida')).toBe('Ver partida')
  expect(t('{de} chamou você para jogar', { de: 'Ana' })).toBe('Ana chamou você para jogar')
  expect(t('Sair|servidor')).toBe('Sair')
  expect(localidade()).toBe('pt-BR')
  definirIdioma('en')
  expect(t('Ver partida')).toBe('View match')
  expect(t('{de} chamou você para jogar', { de: 'Ana' })).toBe('Ana invited you to play')
  expect([t('Sair'), t('Sair|servidor')]).toEqual(['Sign out', 'Leave'])
  expect(localidade()).toBe('en-US')
})

it('começa em português para quem já usava e no idioma do sistema para quem chega', () => {
  expect(['pt-BR', 'pt', 'pt-PT', 'en-US', 'de'].map(idiomaDoSistema)).toEqual(['pt', 'pt', 'pt', 'en', 'en'])
  const antiga = novaPasta()
  writeFileSync(join(antiga, 'janela.json'), '{}')
  carregarIdioma(antiga, 'en-US')
  expect(idioma()).toBe('pt')

  const nova = novaPasta()
  carregarIdioma(nova, 'en-US')
  expect(idioma()).toBe('en')
  // A janela é guardada ao fechar. A escolha da primeira vez continua valendo.
  writeFileSync(join(nova, 'janela.json'), '{}')
  carregarIdioma(nova, 'pt-BR')
  expect(idioma()).toBe('en')
})

it('guarda a troca e recusa um idioma que não existe', () => {
  const pasta = novaPasta()
  expect([mudarIdioma(pasta, 'pt'), mudarIdioma(pasta, 'toString'), mudarIdioma(pasta, 'en')]).toEqual([false, false, true])
  definirIdioma('pt')
  carregarIdioma(pasta, 'pt-BR')
  expect(idioma()).toBe('en')
})

it('traduz os erros que chegam prontos', () => {
  const resposta = { ok: false, erro: 'Esse jogo já está aberto.', nome: 'Esse jogo já está aberto.' }
  expect(traduzirErros(resposta)).toBe(resposta)
  definirIdioma('en')
  expect(traduzirErros(resposta)).toEqual({ ...resposta, erro: 'That game is already open.' })
  expect(traduzirErros({ jogos: [{ nome: 'A', erro: resposta.erro }, { nome: 'B', erro: null }] })).toEqual({
    jogos: [{ nome: 'A', erro: 'That game is already open.' }, { nome: 'B', erro: null }]
  })
  expect(traduzirErros([1, 'dois'])).toEqual([1, 'dois'])
  expect(traduzirErros(null)).toBeNull()
  expect(traduzirMensagem('Uma mensagem que ninguém traduziu.')).toBe('Uma mensagem que ninguém traduziu.')
})

/** Frases inteiras escritas no código, como as dos erros. Um valor no meio vira `7`. */
function frases(pasta: string, fim: RegExp): [string, string][] {
  return readdirSync(pasta, { recursive: true, encoding: 'utf8' })
    .filter((nome) => fim.test(nome) && !nome.includes('node_modules'))
    .flatMap((nome) => {
      const codigo = readFileSync(join(pasta, nome), 'utf8')
        .replace(/\/\*[^]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '')
        .replace(/console\.\w+\([^\n]*/g, '')
      return [...codigo.matchAll(/(['"`])([A-ZÀ-Ú](?:(?!\1)[^\n\\])*[.?!])\1/g)].map((m): [string, string] => [
        nome,
        m[2]!.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, '7')
      ])
    })
    .filter(([, frase]) => frase.includes(' '))
}

it.each([
  ['src/main', /\.ts$/],
  ['../servidor/supabase/functions', /\.ts$/],
  ['../android/src/motor', /\.ts$/],
  ['../android/nativo/app/src/main/java', /\.java$/]
])('tem em inglês tudo o que %s diz à pessoa', (pasta, fim) => {
  definirIdioma('en')
  const sem = frases(pasta, fim).filter(([, frase]) => traduzirMensagem(frase) === frase)
  // O e-mail tem a própria tradução, e as outras duas só quem instala o servidor vê.
  const deFora = ['Se você não pediu este código, ignore este e-mail.', 'If you did not ask for this code, ignore this email.', 'Falta 7.', 'SEGREDO precisa ter pelo menos 32 caracteres.']
  expect(sem.filter(([, frase]) => !deFora.includes(frase))).toEqual([])
})
