interface Props {
  rotulo: string
  /** De 0 a 1. */
  valor: number
  comNumero?: boolean
  aoMudar: (valor: number) => void
}

export function Volume({ rotulo, valor, comNumero, aoMudar }: Props) {
  const porcento = Math.round(valor * 100)
  return (
    <>
      <input
        type="range"
        min={0}
        max={100}
        value={porcento}
        aria-label={rotulo}
        style={{ backgroundSize: `${porcento}% 100%` }}
        onChange={(e) => aoMudar(Number(e.target.value) / 100)}
      />
      {comNumero && <output>{porcento}%</output>}
    </>
  )
}
