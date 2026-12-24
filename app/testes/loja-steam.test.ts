import { expect, it, vi } from 'vitest'
import { enderecoDoIcone, LojaSteam } from '../src/main/loja-steam'

const responder = (...itens: unknown[]) => Response.json({ response: { store_items: itens } })

it('lê as imagens e a descrição de um jogo, em uma consulta só', async () => {
  const buscar = vi.fn(async (_: string) =>
    responder({
      appid: 100,
      success: 1,
      assets: {
        asset_url_format: 'steam/apps/100/${FILENAME}?t=1',
        library_capsule: 'a1/library_capsule.jpg'
      },
      basic_info: { short_description: ' Acenda o farol. ', developers: [{ name: 'A' }, { name: 'B' }] },
      release: { steam_release_date: 1767323045 }
    })
  )
  const loja = new LojaSteam(buscar)
  const [item, ausente] = await Promise.all([loja.item('100'), loja.item('200')])
  expect(ausente).toEqual({ capa: null, arte: null, sobre: null })
  expect(item).toEqual({
    capa: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/100/a1/library_capsule.jpg?t=1',
    arte: null,
    sobre: {
      descricao: 'Acenda o farol.',
      desenvolvedora: 'A, B',
      publicadora: null,
      lancadoEm: '2026-01-02T03:04:05.000Z'
    }
  })
  await loja.item('100')
  expect(buscar).toHaveBeenCalledTimes(1)
  const pedido = new URL(buscar.mock.calls[0]![0]).searchParams.get('input_json')!
  expect(JSON.parse(pedido).ids).toEqual([{ appid: 100 }, { appid: 200 }])
})

it('aceita jogos fora da loja e tenta de novo depois de uma falha', async () => {
  const buscar = vi.fn(async () => responder({ appid: 0, success: 15 }))
  buscar.mockResolvedValueOnce(new Response(null, { status: 500 }))
  const loja = new LojaSteam(buscar)
  await expect(loja.item('100')).rejects.toThrow('500')
  expect(await loja.item('100')).toEqual({ capa: null, arte: null, sobre: null })
})

it('troca o endereço antigo do ícone, onde faltam os dos jogos novos', () => {
  const atual = 'https://shared.akamai.steamstatic.com/community_assets/images/apps/2753000/76d8.jpg'
  const antigo = 'https://steamcdn-a.akamaihd.net/steamcommunity/public/images/apps/2753000/76d8.jpg'
  expect(enderecoDoIcone('2753000', antigo)).toBe(atual)
  expect(enderecoDoIcone('2753000', atual)).toBe(atual)
})

it('lê a raridade das conquistas, menos a das que têm o mesmo nome', async () => {
  const conquista = (localized_name: string, player_percent_unlocked: string) => ({
    localized_name,
    player_percent_unlocked
  })
  const achievements = [conquista('Luz', '8.2'), conquista('Mar', '1'), conquista('Mar', '2')]
  const loja = new LojaSteam(async () => Response.json({ response: { achievements } }))
  expect(await loja.raridades('100')).toEqual(new Map([['Luz', 8.2]]))
  expect(await new LojaSteam(async () => Response.json({ response: {} })).raridades('1')).toEqual(new Map())
})
