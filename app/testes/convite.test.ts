import { expect, it } from 'vitest'
import { convitesNoTexto, lerConvite, linkDoConvite, separarCodigo } from '../src/compartilhado/convite'

it('entende o código e o link, do jeito que a pessoa colar', () => {
  for (const texto of ['TAVE2345', ' tave-2345 ', 'tave 2345', linkDoConvite('TAVE2345'), 'kymera://convite/TAVE2345', `Entra aí: ${linkDoConvite('TAVE2345')}.`]) {
    expect(lerConvite(texto), texto).toBe('TAVE2345')
  }
  expect(separarCodigo('TAVE2345')).toBe('TAVE-2345')
})

it('recusa o que não é um convite do Kymera', () => {
  for (const texto of ['', 'errado', 'TAVE23456', 'https://exemplo.com/convite/TAVE2345', 'https://kymera.ornsoft.com.br/convite/TAVE23456']) {
    expect(lerConvite(texto), texto).toBeNull()
  }
})

it('acha os convites de uma mensagem, sem repetir', () => {
  const link = linkDoConvite('TAVE2345')
  expect(convitesNoTexto(`${link} ou ${link.toLowerCase()} e ${linkDoConvite('NOVO2345')}`)).toEqual(['TAVE2345', 'NOVO2345'])
  expect(convitesNoTexto('O código é TAVE-2345')).toEqual([])
})
