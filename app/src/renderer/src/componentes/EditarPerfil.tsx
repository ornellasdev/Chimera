import { useState } from 'react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { normalizar } from '../formato'
import { Dialogo } from './Dialogo'
import { Capa } from './Imagens'

interface Props {
  /** Do mais jogado ao menos jogado. */
  jogos: JogoNaTela[]
  atual: string | null
  aoEscolher: (id: string | null) => void
  aoFechar: () => void
}

export function EditarPerfil({ jogos, atual, aoEscolher, aoFechar }: Props) {
  const [escolhido, setEscolhido] = useState(atual)
  const [busca, setBusca] = useState('')
  const termo = normalizar(busca.trim())
  const visiveis = jogos.filter((j) => j.arte && normalizar(j.nome).includes(termo)).slice(0, 24)
  return (
    <Dialogo
      titulo="Editar perfil"
      confirmar="Salvar"
      aoConfirmar={async () => {
        aoEscolher(escolhido)
        return { ok: true }
      }}
      aoFechar={aoFechar}
    >
      <label className="campo">
        Jogo da capa do perfil
        <input
          type="search"
          placeholder="Buscar nos seus jogos"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </label>
      <div className="escolha" role="group" aria-label="Jogos">
        {visiveis.map((jogo) => (
          <button
            key={jogo.id}
            type="button"
            aria-label={jogo.nome}
            title={jogo.nome}
            aria-pressed={escolhido === jogo.id}
            onClick={() => setEscolhido(jogo.id)}
          >
            <Capa jogo={jogo} />
          </button>
        ))}
        {visiveis.length === 0 && <p>Nenhum jogo encontrado.</p>}
      </div>
      <button type="button" className="mais" disabled={escolhido === null} onClick={() => setEscolhido(null)}>
        Usar sempre o mais jogado
      </button>
    </Dialogo>
  )
}
