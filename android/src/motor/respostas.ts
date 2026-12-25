import { idioma } from '@app/compartilhado/idioma'
import { traduzirErros } from '@app/compartilhado/mensagens'

const PARTES = ['anexos', 'servidores', 'administracao', 'protecao', 'partidas', 'pagina', 'retro', 'saves', 'voz']

/** O motor escreve os erros em português, como o servidor. Para a tela, eles saem no idioma da pessoa. */
export function traduzirRespostas<T extends object>(motor: T): T {
  if (idioma() === 'pt') return motor
  // Guardados, para cada função continuar a mesma entre uma leitura e outra.
  const prontos = new Map<PropertyKey, unknown>()
  return new Proxy(motor, {
    get(alvo, nome) {
      if (prontos.has(nome)) return prontos.get(nome)
      const valor: unknown = Reflect.get(alvo, nome, alvo)
      let pronto: unknown
      if (typeof valor === 'function') {
        pronto = (...dados: unknown[]) => {
          const resposta: unknown = valor.apply(alvo, dados)
          return resposta instanceof Promise ? resposta.then(traduzirErros) : traduzirErros(resposta)
        }
      } else if (typeof nome === 'string' && PARTES.includes(nome) && typeof valor === 'object' && valor !== null) {
        pronto = traduzirRespostas(valor)
      } else return valor
      prontos.set(nome, pronto)
      return pronto
    }
  })
}
