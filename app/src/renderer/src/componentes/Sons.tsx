import { EFEITOS, tocarEfeito } from '../voz/efeitos'
import { useVoz } from '../voz/contexto'
import { mudarSons, tocarAviso, useSons } from '../voz/sons'
import { Volume } from './Volume'

/** Os efeitos que todos da sala ouvem, dentro de um quadro do `Menu`. */
export function EfeitosSonoros() {
  const { chamada, estado } = useVoz()
  const { efeitos } = useSons()
  return (
    <div className="efeitos">
      <ul>
        {EFEITOS.map((efeito) => (
          <li key={efeito.id}>
            <button type="button" onClick={() => chamada.tocarEfeito(efeito)}>
              <span aria-hidden>{efeito.emoji}</span>
              {efeito.nome}
            </button>
          </li>
        ))}
      </ul>
      <label>
        Volume para você
        <span className="volume">
          <Volume rotulo="Volume dos efeitos para você" valor={efeitos} comNumero aoMudar={(v) => mudarSons({ efeitos: v })} />
        </span>
      </label>
      {estado.surdo && <p>Você não ouve os efeitos porque desligou o som da chamada.</p>}
    </div>
  )
}

/** Quem acabou de tocar um efeito, onde as fotos das pessoas não aparecem. */
export function QuemTocou() {
  const { estado } = useVoz()
  const tocaram = estado.pessoas.flatMap((p) => ({ ...p, efeito: estado.efeitos.get(p.id) }))
  return (
    <ul className="quem-tocou" aria-label="Efeitos sonoros tocados agora">
      {tocaram.map(({ id, eu, nome, efeito }) => efeito && (
        <li key={id}>
          <span aria-hidden>{efeito.emoji}</span>
          {eu ? 'Você' : nome}
        </li>
      ))}
    </ul>
  )
}

const DE_EXEMPLO = EFEITOS.find((e) => e.id === 'vitoria')!

/** O volume dos sons do próprio Kymera na chamada. */
export function AjustarSons() {
  const { avisos, efeitos } = useSons()
  return (
    <div className="aparelhos">
      <Ajuste
        rotulo="Avisos da chamada"
        explicacao="Tocam quando alguém entra, sai, cai ou volta. No zero, ficam desligados."
        valor={avisos}
        aoMudar={(v) => mudarSons({ avisos: v })}
        ouvir={() => tocarAviso('entrou')}
      />
      <Ajuste
        rotulo="Efeitos sonoros"
        explicacao="Os sons que as pessoas tocam na sala. No zero, você não ouve nenhum."
        valor={efeitos}
        aoMudar={(v) => mudarSons({ efeitos: v })}
        ouvir={() => tocarEfeito(DE_EXEMPLO)}
      />
    </div>
  )
}

interface PropsDoAjuste {
  rotulo: string
  explicacao: string
  valor: number
  aoMudar: (valor: number) => void
  ouvir: () => void
}

function Ajuste({ rotulo, explicacao, valor, aoMudar, ouvir }: PropsDoAjuste) {
  return (
    <div className="aparelho">
      <div className="campo">
        <span>{rotulo}</span>
        <span className="volume">
          <Volume rotulo={rotulo} valor={valor} comNumero aoMudar={aoMudar} />
        </span>
        <small>{explicacao}</small>
      </div>
      <button type="button" className="secundario" aria-label={`Ouvir: ${rotulo}`} disabled={valor === 0} onClick={ouvir}>
        Ouvir
      </button>
    </div>
  )
}
