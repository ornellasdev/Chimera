import type { ContaNaTela } from '@app/compartilhado/api'
import { BotoesDeLogin, NoNavegador } from '@app/renderer/src/componentes/Entrar'
import logo from '@app/renderer/src/logo.svg'

interface Props {
  conta: ContaNaTela
  aoFalhar: (erro: string) => void
}

export function Entrada({ conta, aoFalhar }: Props) {
  return (
    <main className="entrada">
      {conta.entrando ? (
        <NoNavegador />
      ) : (
        <>
          <img src={logo} alt="" />
          <h1>Kymera</h1>
          <p>Seus jogos, suas horas e suas conquistas da Steam, no celular.</p>
          <BotoesDeLogin
            provedores={conta.provedores}
            verbo="Entrar com"
            aoTerminar={(resultado) => {
              if (!resultado.ok) aoFalhar(resultado.erro)
            }}
          />
        </>
      )}
    </main>
  )
}
