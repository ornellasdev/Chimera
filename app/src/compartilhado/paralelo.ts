export function emPartes<T>(itens: T[], tamanho: number): T[][] {
  return Array.from({ length: Math.ceil(itens.length / tamanho) }, (_, i) =>
    itens.slice(i * tamanho, (i + 1) * tamanho)
  )
}

/** Faz a tarefa com cada item, `juntos` por vez e em ordem. Se ela devolver `false`, os próximos não começam. */
export async function emParalelo<T>(
  itens: T[],
  juntos: number,
  tarefa: (item: T) => Promise<boolean>
): Promise<void> {
  const fila = itens.values()
  let parou = false
  const trabalhar = async () => {
    for (const item of fila) {
      if (parou || !(await tarefa(item))) {
        parou = true
        return
      }
    }
  }
  await Promise.all(Array.from({ length: juntos }, trabalhar))
}
