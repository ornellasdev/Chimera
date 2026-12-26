import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from '@babel/parser'
import { expect, it } from 'vitest'

/** Nomes próprios e palavras iguais nos dois idiomas. */
const IGUAIS = new Set(
  (
    // Estes três passam por `t` dentro de quem os recebe.
    'a câmera,o microfone,Entrar com,' +
    // A busca das configurações acha a troca de idioma em qualquer um dos dois.
    'idioma língua português inglês language english portuguese,' +
    'ABCD-2345,Alpha,Bio,Kymera Staff,Chat,Ctrl + K,Epic Games,GG.deals,Kymera Pro,Launcher,RetroAchievements,Search KLIPY,Discord,Emojis,FPS,GIF,GIFs,Google Drive,Kymera,KYMERA,Laser,MangoHud,Mods,Multiview,Offline,Online,Original,Overlay,PC,Play Store,' +
    'PlayStation Store,PS4 / PS5,Saves,Social,Solus,Spotify,Steam,Battle.net,Suspense,Trailer,Trailers,Web API Key,Windows,Linux,Xbox,Xbox Store,XP,Zoom'
  ).split(',')
)
const DE_TEXTO = /^(aria-label|title|placeholder|alt|rotulo|titulo|nome|texto|dica|aviso)$/

type No = { type: string; loc?: { start: { line: number } }; [campo: string]: any }

/** Os textos que uma tela mostra sem passar por `t`, e por isso ficariam em português no Kymera em inglês. */
function semTraducao(codigo: string): string[] {
  const achados: string[] = []
  const anotar = (no: No, texto: string) => {
    const limpo = texto.replace(/\s+/g, ' ').trim()
    if (/\p{L}{2}/u.test(limpo) && !IGUAIS.has(limpo)) achados.push(`${no.loc!.start.line}: ${limpo}`)
  }
  /** Uma frase, e não o nome de uma classe ou de um evento. */
  const pareceTexto = (texto: string) => !texto.startsWith('Bearer ') && /^\p{Lu}\p{L}*[ ,.…]|[À-ÿ]/u.test(texto.trim())
  const ver = (no: unknown): void => {
    if (Array.isArray(no)) return no.forEach(ver)
    if (typeof no !== 'object' || no === null || !('type' in no)) return
    const este = no as No
    if (/^(Import|TS(Type|Interface|Union|Literal))/.test(este.type)) return
    if (este.type === 'CallExpression') {
      const chamada = codigo.slice(este.callee.start, este.callee.end)
      if (chamada === 't') return ver(este.arguments.slice(1))
      if (/^(console\.|traduzirMensagem$)/.test(chamada) || chamada === 'Error') return
    }
    if (este.type === 'NewExpression' && este.callee.name === 'Error') return
    if (este.type === 'JSXAttribute') {
      const nome = String(este.name.name)
      if (nome === 'className') return
      if (DE_TEXTO.test(nome) && este.value?.type === 'StringLiteral') return anotar(este, este.value.value)
    }
    if (este.type === 'JSXText') return anotar(este, este.value)
    if (este.type === 'StringLiteral' && pareceTexto(este.value)) return anotar(este, este.value)
    if (este.type === 'TemplateLiteral') {
      const texto = este.quasis.map((parte: No) => parte.value.cooked).join('7')
      if (pareceTexto(texto)) anotar(este, texto)
    }
    for (const [campo, valor] of Object.entries(este)) {
      if (campo === 'loc' || campo.endsWith('Comments') || (campo === 'key' && este.type === 'ObjectProperty')) continue
      ver(valor)
    }
  }
  ver(parse(codigo, { sourceType: 'module', plugins: ['typescript', 'jsx'] }).program.body)
  return achados
}

it('acha um texto que não passou por `t`', () => {
  const codigo = `const a = <p title="Voltar">Olá, {nome} {t('Sair')}<i className="Uma Classe" />{\`Você tem \${n}\`}</p>`
  expect(semTraducao(codigo)).toEqual(['1: Voltar', '1: Olá,', '1: Você tem 7'])
})

it.each(['src/renderer/src', '../android/src'])('não deixa texto sem tradução em %s', (pasta) => {
  const achados = readdirSync(pasta, { recursive: true, encoding: 'utf8' })
    .filter((nome) => /\.tsx?$/.test(nome) && !nome.endsWith('.d.ts'))
    // O celular de mentira dos testes.
    .filter((nome) => nome !== join('motor', 'celular.ts'))
    .flatMap((nome) => semTraducao(readFileSync(join(pasta, nome), 'utf8')).map((achado) => `${nome}:${achado}`))
  expect(achados, 'use t(…) e escreva a tradução em src/compartilhado/ingles.ts').toEqual([])
})
