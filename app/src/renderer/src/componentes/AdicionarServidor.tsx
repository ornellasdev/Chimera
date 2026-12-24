import { Plus, Ticket } from 'lucide-react'
import { useState } from 'react'
import type { CaraDoServidor, Resultado } from '../../../compartilhado/api'
import { lerConvite } from '../../../compartilhado/convite'
import { ResumoDoConvite, useConvite } from './Convites'
import { Dialogo } from './Dialogo'
import { CamposDoServidor, SERVIDOR_NOVO } from './Servidores'

interface Props {
  /** O link que abriu o Kymera. */
  convite?: string | null
  aoAbrir: (servidor: string) => void
  aoFechar: () => void
}

/** Um lugar só para ter mais um servidor: criar o próprio ou entrar em um com código ou link. */
export function DialogoAdicionarServidor({ convite = null, aoAbrir, aoFechar }: Props) {
  const [como, setComo] = useState<'criar' | 'entrar'>(convite ? 'entrar' : 'criar')
  const [cara, setCara] = useState<CaraDoServidor>(SERVIDOR_NOVO)
  const [texto, setTexto] = useState(convite ?? '')
  const codigo = lerConvite(texto)
  const achado = useConvite(como === 'entrar' ? codigo : null)

  const confirmar = async (): Promise<Resultado> => {
    if (como === 'entrar' && !codigo) return { ok: false, erro: 'Isso não parece um convite do Kymera. Confira o código ou o link.' }
    const { servidores } = window.kymera
    const resultado = await (como === 'criar' ? servidores.criar(cara) : servidores.aceitarConvite(codigo!))
    if (resultado.ok) aoAbrir(resultado.id)
    return resultado
  }
  return (
    <Dialogo
      titulo="Adicionar servidor"
      confirmar={como === 'criar' ? 'Criar' : achado?.ok && achado.convite.dentro ? 'Abrir' : 'Entrar'}
      aoConfirmar={confirmar}
      aoFechar={aoFechar}
    >
      <fieldset className="partes">
        <legend className="so-leitor">O que você quer fazer</legend>
        <label>
          <input type="radio" name="como" checked={como === 'criar'} onChange={() => setComo('criar')} />
          <Plus aria-hidden size={18} />
          Criar novo
        </label>
        <label>
          <input type="radio" name="como" checked={como === 'entrar'} onChange={() => setComo('entrar')} />
          <Ticket aria-hidden size={18} />
          Usar convite
        </label>
      </fieldset>
      {como === 'criar' ? (
        <CamposDoServidor cara={cara} aoMudar={setCara} />
      ) : (
        <>
          <label className="campo">
            Código ou link do convite
            <input
              value={texto}
              placeholder="ABCD-2345 ou o link que você recebeu"
              maxLength={200}
              required
              autoFocus
              spellCheck={false}
              autoCapitalize="none"
              onChange={(e) => setTexto(e.target.value)}
            />
          </label>
          {codigo && !achado && <p role="status">Procurando o servidor…</p>}
          {achado && (achado.ok ? <ResumoDoConvite convite={achado.convite} /> : <p role="status">{achado.erro}</p>)}
          <p>Quem está no servidor passa a ver o seu nome e a sua foto.</p>
        </>
      )}
    </Dialogo>
  )
}
