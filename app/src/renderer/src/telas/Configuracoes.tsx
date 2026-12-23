import { useEffect, useState } from 'react'
import type { InfoApp } from '../../../compartilhado/api'

const NOMES = { windows: 'Windows', linux: 'Linux', outro: 'Outro' } as const

export function Configuracoes() {
  const [info, setInfo] = useState<InfoApp | null>(null)

  useEffect(() => {
    void window.kymera.infoApp().then(setInfo)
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
      {info?.linux && (
        <>
          <h2>Jogos no Linux</h2>
          <dl className="sobre">
            <dt>Jogos de Windows</dt>
            <dd>{info.linux.jogosDeWindows ?? 'Instale o umu-launcher ou o Wine'}</dd>
            <dt>Modo de desempenho</dt>
            <dd>{info.linux.modoDesempenho ? 'Ligado durante o jogo' : 'Não disponível'}</dd>
          </dl>
        </>
      )}
    </>
  )
}
