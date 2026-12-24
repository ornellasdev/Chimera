import { expect, it } from 'vitest'
import { emParalelo, emPartes } from '../src/compartilhado/paralelo'

it('divide em partes', () => {
  expect(emPartes([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  expect(emPartes([], 2)).toEqual([])
})

it('não começa os próximos depois de um `false`', async () => {
  const feitos: number[] = []
  await emParalelo([1, 2, 3, 4, 5, 6], 2, async (n) => {
    feitos.push(n)
    await Promise.resolve()
    return n < 3
  })
  expect(feitos).toEqual([1, 2, 3, 4])
})
