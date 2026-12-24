import type { AtualizacaoNaTela, NovidadesNaTela } from '../../../compartilhado/api'
import { Dialogo } from './Dialogo'

function ListaNovidades({ itens }: { itens: string[] }) {
  return (
    <ul className="novidades">
      {itens.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

export function DialogoNovidades({
  novidades,
  aoFechar
}: {
  novidades: NovidadesNaTela
  aoFechar: () => void
}) {
  return (
    <Dialogo
      titulo={`Novidades da versão ${novidades.versao}`}
      confirmar="Entendi"
      cancelar={null}
      aoConfirmar={async () => ({ ok: true })}
      aoFechar={aoFechar}
    >
      <ListaNovidades itens={novidades.itens} />
    </Dialogo>
  )
}

export function DialogoAtualizacao({
  atualizacao: { estado, versao, novidades, progresso, pedeSenha },
  noCelular = false,
  aoFechar
}: {
  atualizacao: AtualizacaoNaTela
  noCelular?: boolean
  aoFechar: () => void
}) {
  if (estado === 'pronta' || estado === 'instalando') {
    return (
      <Dialogo
        key="instalar"
        titulo={`Kymera ${versao} pronto para instalar`}
        confirmar={estado === 'instalando' ? 'Instalando…' : noCelular ? 'Instalar' : 'Reiniciar e instalar'}
        cancelar="Depois"
        aoConfirmar={() => window.kymera.instalarAtualizacao()}
        aoFechar={aoFechar}
      >
        <p>
          {noCelular
            ? 'O Android pede a sua confirmação e fecha o Kymera. Depois, é só abrir de novo.'
            : 'O Kymera fecha e abre de novo na versão nova.'}
          {pedeSenha && ' O sistema vai pedir a sua senha.'}
        </p>
      </Dialogo>
    )
  }
  const baixando = estado === 'baixando'
  return (
    <Dialogo
      key="baixar"
      titulo={`Kymera ${versao} disponível`}
      confirmar={baixando ? `Baixando… ${progresso}%` : 'Baixar atualização'}
      cancelar={baixando ? 'Baixar em segundo plano' : 'Depois'}
      ocupado={baixando}
      aoConfirmar={() => window.kymera.baixarAtualizacao()}
      fecharAoConfirmar={false}
      aoFechar={aoFechar}
    >
      {novidades.length > 0 && <ListaNovidades itens={novidades} />}
      {baixando && <progress aria-label="Download da atualização" max={100} value={progresso} />}
    </Dialogo>
  )
}
