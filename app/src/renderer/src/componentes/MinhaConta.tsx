import { useState } from 'react'
import type { ContaNaTela, Provedor, ResultadoLogin } from '../../../compartilhado/api'
import { NOMES_DOS_LOGINS } from '../formato'
import { Dialogo } from './Dialogo'
import { BotoesDeLogin, DialogoNome, IconeLogin, NoNavegador } from './Entrar'

interface Props {
  conta: ContaNaTela & { nome: string }
  aoFalhar: (erro: string) => void
}

/** Nome e formas de entrar da conta aberta. */
export function MinhaConta({ conta, aoFalhar }: Props) {
  const [aberto, setAberto] = useState<'nome' | 'apagar' | null>(null)
  const fechar = () => setAberto(null)

  return (
    <>
      <h2>Conta</h2>
      <dl className="sobre">
        <dt>Nome</dt>
        <dd>
          {conta.nome}{' '}
          <button type="button" className="mais" onClick={() => setAberto('nome')}>
            Mudar nome
          </button>
        </dd>
      </dl>
      <h3 className="subtitulo">Formas de entrar</h3>
      <FormasDeEntrar conta={conta} aoFalhar={aoFalhar} />
      <h3 className="subtitulo">Seus dados</h3>
      <p className="nota">
        O servidor do Kymera guarda seu perfil (nome, foto, descrição e arte), suas formas de entrar, sua lista de amigos,
        se você está online, o jogo aberto e, se você ligar a opção, a música do Spotify. Só amigos que você aceitou veem sua descrição, sua situação, o jogo e a música, e ninguém
        vê suas formas de entrar.
      </p>
      <div className="botoes">
        <button type="button" className="secundario" onClick={() => setAberto('apagar')}>
          Apagar minha conta
        </button>
      </div>

      {aberto === 'nome' && <DialogoNome atual={conta.nome} aoFechar={fechar} />}
      {aberto === 'apagar' && (
        <Dialogo
          titulo="Apagar minha conta?"
          confirmar="Apagar e sair"
          perigo
          aoConfirmar={() => window.kymera.apagarDadosDeAmigos()}
          aoFechar={fechar}
        >
          <p>
            Seu perfil, suas formas de entrar, seus amigos, pedidos e código são apagados do servidor, e você sai
            da conta. Não dá para desfazer. Os jogos e as horas deste computador continuam aqui.
          </p>
        </Dialogo>
      )}
    </>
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
