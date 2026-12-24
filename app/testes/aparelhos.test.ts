import { beforeEach, expect, it, vi } from 'vitest'

const guardados = new Map<string, string>()
let ligados: { kind: string; deviceId: string; label: string }[] = []
vi.stubGlobal('HTMLMediaElement', class {})
vi.stubGlobal('localStorage', {
  getItem: (chave: string) => guardados.get(chave) ?? null,
  setItem: (chave: string, valor: string) => guardados.set(chave, valor),
  removeItem: (chave: string) => guardados.delete(chave)
})
vi.stubGlobal('navigator', { mediaDevices: { enumerateDevices: async () => ligados } })
const { acharEscolhido, aparelhoEscolhido, escolherAparelho, listarAparelhos, traduzirNome } = await import(
  '../src/renderer/src/voz/aparelhos'
)

const microfone = (deviceId: string, label: string) => ({ kind: 'audioinput', deviceId, label })
beforeEach(() => {
  guardados.clear()
  ligados = [microfone('default', 'Padrão'), microfone('a', 'Fone da Ana'), microfone('b', 'Webcam')]
})

it('lista só os aparelhos de verdade', async () => {
  ligados.push(microfone('c', 'Kymera-som-da-tela'), microfone('d', ''), { kind: 'videoinput', deviceId: 'e', label: 'Webcam' })
  expect((await listarAparelhos('audioinput')).map((a) => a.id)).toEqual(['a', 'b'])
})

it('acha o aparelho escolhido mesmo com outro id, e volta ao padrão se ele for desligado', async () => {
  expect(await acharEscolhido('audioinput')).toBeUndefined()
  escolherAparelho('audioinput', { id: 'a', nome: 'Fone da Ana' })
  expect(await acharEscolhido('audioinput')).toBe('a')
  ligados = [microfone('novo', 'Fone da Ana')]
  expect(await acharEscolhido('audioinput')).toBe('novo')
  ligados = [microfone('b', 'Webcam')]
  expect(await acharEscolhido('audioinput')).toBeUndefined()
})

it('ignora uma escolha estragada', () => {
  guardados.set('microfone', '{')
  expect(aparelhoEscolhido('audioinput')).toBeNull()
})

it('diz em português os nomes que o Android dá', () => {
  expect(traduzirNome('Speakerphone')).toBe('Alto-falante')
  expect(traduzirNome('camera2 1, facing front')).toBe('Câmera frontal (1)')
  expect(traduzirNome('Fone da Ana')).toBe('Fone da Ana')
})
