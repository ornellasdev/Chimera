import { useEffect, useState } from 'react'
import type { InfoApp } from '../../../compartilhado/api'

const NOMES = { windows: 'Windows', linux: 'Linux', outro: 'Outro' } as const

export function Configuracoes() {
  const [info, setInfo] = useState<InfoApp | null>(null)

  useEffect(() => {
    void window.chimera.infoApp().then(setInfo)
  }, [])

  return (
    <>
      <header className="cabecalho">
        <h1>Configurações</h1>
      </header>
      <h2>Sobre</h2>
      <dl className="sobre">
        <dt>Versão</dt>
        <dd data-testid="versao">{info?.versao ?? '…'}</dd>
        <dt>Sistema</dt>
        <dd>{info ? NOMES[info.sistema] : '…'}</dd>
      </dl>
    </>
  )
}
