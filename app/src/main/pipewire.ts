/** A saída de som que ninguém ouve, onde se junta o que vai para a transmissão. */
export const SAIDA = 'kymera_tela'

/** Uma parte do que o `pw-dump` escreve. */
export interface ObjetoDoPipeWire {
  id: number
  type: string
  info?: { props?: Record<string, unknown> } | null
}

/** Do canal de quem toca para os canais da saída. Os canais de trás de um som 5.1 ficam de fora. */
const DESTINOS: Record<string, string[]> = { FL: ['FL'], FR: ['FR'], FC: ['FL', 'FR'], MONO: ['FL', 'FR'] }

/** As portas que ainda precisam ser ligadas para a saída receber o som de todos os outros programas. */
export function ligacoesQueFaltam(objetos: ObjetoDoPipeWire[], nossos: ReadonlySet<number>): [number, number][] {
  const doTipo = (tipo: string) =>
    objetos.flatMap((o) => (o.type === `PipeWire:Interface:${tipo}` && o.info?.props ? [{ id: o.id, props: o.info.props }] : []))
  const processos = new Map(doTipo('Client').map((c) => [c.id, c.props['application.process.id'] ?? c.props['pipewire.sec.pid']]))
  const nos = doTipo('Node')
  const saida = nos.find((n) => n.props['node.name'] === SAIDA)
  if (!saida) return []
  const programas = new Set(
    nos
      .filter(
        ({ props }) =>
          props['media.class'] === 'Stream/Output/Audio' &&
          // Efeitos e atalhos entre saídas repetiriam o som de um programa que já entrou.
          props['node.link-group'] === undefined &&
          !nossos.has(Number(props['application.process.id'] ?? processos.get(Number(props['client.id']))))
      )
      .map((n) => n.id)
  )
  const portas = doTipo('Port')
  const entradas = new Map(
    portas
      .filter((p) => p.props['node.id'] === saida.id && p.props['port.direction'] === 'in')
      .map((p) => [p.props['audio.channel'], p.id])
  )
  const feitas = new Set(doTipo('Link').map((l) => `${l.props['link.output.port']} ${l.props['link.input.port']}`))
  return portas
    .filter((p) => programas.has(Number(p.props['node.id'])) && p.props['port.direction'] === 'out')
    .flatMap((p) =>
      (DESTINOS[String(p.props['audio.channel'])] ?? []).flatMap((canal): [number, number][] => {
        const entrada = entradas.get(canal)
        return entrada === undefined || feitas.has(`${p.id} ${entrada}`) ? [] : [[p.id, entrada]]
      })
    )
}
