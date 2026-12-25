import { useState } from 'react'
import type { ContaNaTela, Provedor, ResultadoLogin } from '../../../compartilhado/api'
import { NOMES_DOS_LOGINS } from '../formato'
import { Dialogo } from './Dialogo'
import { BotoesDeLogin, IconeLogin, NoNavegador } from './Entrar'

interface Props {
  conta: ContaNaTela & { nome: string }
  aoFalhar: (erro: string) => void
}

/** O que o servidor guarda da pessoa e quem vê. */
export function SeusDados() {
  return (
    <p className="nota">
      O servidor do Kymera guarda seu perfil (nome, foto, descrição e arte), suas formas de entrar, sua lista de amigos,
      se você está online, o jogo aberto e, se você ligar a opção, a música do Spotify. Só amigos que você aceitou veem sua
      descrição, sua situação, o jogo e a música, e ninguém vê suas formas de entrar.
    </p>
  )
}

/** Logins da conta aberta, com os botões de ligar e desligar. */
export function FormasDeEntrar({ conta, aoFalhar }: Props) {
  const [juntando, setJuntando] = useState(false)
  const [desligando, setDesligando] = useState<Provedor | null>(null)
  const faltam = conta.provedores.filter((p) => !conta.logins.some((l) => l.provedor === p))

  const aoTerminar = (resultado: ResultadoLogin) => {
    if (resultado.ok) return
    if (resultado.juntar) setJuntando(true)
    else aoFalhar(resultado.erro)
  }

  return (
    <>
      <ul className="logins-ligados" aria-label="Formas de entrar">
        {conta.logins.map(({ provedor, rotulo }) => (
          <li key={provedor}>
            <IconeLogin provedor={provedor} />
            <span>
              <strong>{NOMES_DOS_LOGINS[provedor]}</strong> {rotulo}
            </span>
            {conta.logins.length > 1 && (
              <button
                type="button"
                className="mais"
                aria-label={`Desligar ${NOMES_DOS_LOGINS[provedor]}`}
                onClick={() => setDesligando(provedor)}
              >
                Desligar
              </button>
            )}
          </li>
        ))}
      </ul>
      {conta.entrando ? (
        <NoNavegador />
      ) : (
        faltam.length > 0 && (
          <>
            <p className="nota">Ligue outra forma de entrar para não perder a conta se ficar sem uma delas.</p>
            <BotoesDeLogin provedores={faltam} humano={conta.humano} verbo="Ligar" aoTerminar={aoTerminar} />
          </>
        )
      )}
      {juntando && <DialogoJuntar aoFechar={() => setJuntando(false)} />}
      {desligando && (
        <Dialogo
          titulo={`Desligar ${NOMES_DOS_LOGINS[desligando]}?`}
          confirmar="Desligar"
          perigo
          aoConfirmar={() => window.kymera.desligarLogin(desligando)}
          aoFechar={() => setDesligando(null)}
        >
          <p>
            Você deixa de entrar nesta conta por aqui.
            {desligando === 'steam' &&
              ' Os jogos não instalados, as conquistas e a foto da Steam somem do Kymera até você ligar de novo.'}
          </p>
        </Dialogo>
      )}
    </>
  )
}

/** O último login é de outra conta da pessoa. */
export function DialogoJuntar({ aoFechar }: { aoFechar: () => void }) {
  return (
    <Dialogo
      titulo="Juntar as duas contas?"
      confirmar="Juntar"
      aoConfirmar={() => window.kymera.juntarContas()}
      aoFechar={aoFechar}
    >
      <p>
        Esse login já é de outra conta do Kymera. Se as duas são suas, os amigos e as formas de entrar da
        outra vêm para esta, e a outra deixa de existir. Não dá para desfazer.
      </p>
    </Dialogo>
  )
}
