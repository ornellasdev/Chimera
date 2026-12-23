import { useState } from 'react'
import { version } from '../../package.json'
import { Dialogo } from '@app/renderer/src/componentes/Dialogo'
import { Cabecalho } from '../Cabecalho'
import { mudarFundo, pretoPuro } from '../fundo'

interface Props {
  nome: string
  aoVoltar: () => void
  aoSair: () => void
}

export function Configuracoes({ nome, aoVoltar, aoSair }: Props) {
  const [preto, setPreto] = useState(pretoPuro)
  const [dialogo, setDialogo] = useState<'sair' | 'apagar' | null>(null)
  const fechar = () => setDialogo(null)
  const sair = async () => {
    await window.kymera.sair()
    aoSair()
    return { ok: true as const }
  }
  const apagar = async () => {
    const resultado = await window.kymera.apagarDadosDeAmigos()
    if (resultado.ok) aoSair()
    return resultado
  }
  return (
    <div className="configuracoes">
      <Cabecalho titulo="Configurações" aoVoltar={aoVoltar} />
      <label className="opcao">
        <span>
          <strong>Fundo preto puro</strong>
          <small>Gasta menos bateria nas telas AMOLED.</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={preto}
          onChange={(e) => {
            mudarFundo(e.target.checked)
            setPreto(e.target.checked)
          }}
        />
      </label>
      <div className="opcao">
        <span>
          <strong>Conta</strong>
          <small>{nome}</small>
        </span>
        <button type="button" className="secundario" onClick={() => setDialogo('sair')}>
          Sair
        </button>
      </div>
      <div className="opcao">
        <span>
          <strong>Versão</strong>
          <small>{version} para Android</small>
        </span>
      </div>
      <div className="opcao">
        <span>
          <strong>Apagar minha conta</strong>
          <small>Remove seus dados do servidor do Kymera.</small>
        </span>
        <button type="button" className="secundario" onClick={() => setDialogo('apagar')}>
          Apagar
        </button>
      </div>
      {dialogo === 'sair' && (
        <Dialogo titulo="Sair da conta?" confirmar="Sair" perigo aoConfirmar={sair} aoFechar={fechar}>
          <p>Os favoritos marcados neste celular também são apagados.</p>
        </Dialogo>
      )}
      {dialogo === 'apagar' && (
        <Dialogo titulo="Apagar minha conta?" confirmar="Apagar e sair" perigo aoConfirmar={apagar} aoFechar={fechar}>
          <p>
            Seu nome, suas formas de entrar, seus amigos, pedidos e código são apagados do servidor, também
            para o computador. Não dá para desfazer.
          </p>
        </Dialogo>
      )}
    </div>
  )
}
