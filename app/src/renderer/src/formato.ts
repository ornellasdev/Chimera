export function formatarTempo(segundos: number): string {
  const minutos = Math.floor(segundos / 60)
  if (minutos < 1) return 'Menos de 1 min'
  if (minutos < 60) return `${minutos} min`
  return `${Math.floor(minutos / 60).toLocaleString('pt-BR')} h`
}

const inicioDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

export function formatarUltimaVez(iso: string | null, agora = new Date()): string {
  if (!iso) return 'Nunca jogado'
  const data = new Date(iso)
  const dias = Math.round((inicioDoDia(agora) - inicioDoDia(data)) / 86_400_000)
  if (dias <= 0) return 'Jogado hoje'
  if (dias === 1) return 'Jogado ontem'
  if (dias < 7) return `Jogado há ${dias} dias`
  return `Jogado em ${data.toLocaleDateString('pt-BR')}`
}

/** Texto sem acentos nem maiúsculas, para a busca. */
export const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export function iniciais(nome: string): string {
  const palavras = nome.split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p))
  return palavras
    .slice(0, 2)
    .map((p) => [...p][0]!.toLocaleUpperCase('pt-BR'))
    .join('')
}

/** Cor estável por jogo, usada enquanto não há capa. */
export function matiz(id: string): number {
  let soma = 0
  for (const letra of id) soma = (soma * 31 + letra.charCodeAt(0)) % 360
  return soma
}
