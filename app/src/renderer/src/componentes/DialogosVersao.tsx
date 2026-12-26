import { ChevronDown } from 'lucide-react'
import type { AtualizacaoNaTela, NovidadesNaTela } from '../../../compartilhado/api'
import { useAtualizar } from '../atualizar'
import { Dialogo } from './Dialogo'
import { t } from '../../../compartilhado/idioma'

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
      titulo={t('Novidades da versão {versao}', { versao: novidades.versao })}
      confirmar={t('Entendi')}
      cancelar={null}
      aoConfirmar={async () => ({ ok: true })}
      aoFechar={aoFechar}
    >
      <ListaNovidades itens={novidades.itens} />
      {novidades.anteriores.length > 0 && (
        <details className="versoes-anteriores">
          <summary>
            {t('Versões anteriores')}
            <ChevronDown size={18} aria-hidden />
          </summary>
          {novidades.anteriores.map(({ versao, itens }) => (
            <section key={versao}>
              <h3>{versao}</h3>
              <ListaNovidades itens={itens} />
            </section>
          ))}
        </details>
      )}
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
  const interrompe = useAtualizar()?.interrompe
  if (estado === 'pronta' || estado === 'instalando') {
    return (
      <Dialogo
        key="instalar"
        titulo={t('Kymera {versao} pronto para instalar', { versao })}
        confirmar={estado === 'instalando' ? t('Instalando…') : noCelular ? t('Instalar') : t('Reiniciar e instalar')}
        cancelar={t('Depois')}
        ocupado={estado === 'instalando'}
        aoConfirmar={() => window.kymera.instalarAtualizacao()}
        aoFechar={aoFechar}
      >
        <p>
          {noCelular
            ? t('O Android pede a sua confirmação e fecha o Kymera. Depois, é só abrir de novo.')
            : t('O Kymera fecha e abre de novo na versão nova.')}
          {pedeSenha && t(' O sistema vai pedir a sua senha.')}
        </p>
        {interrompe === 'jogo' && <p>{t('Há um jogo aberto. Feche o jogo antes de instalar, para o Kymera não perder a conta das horas.')}</p>}
        {interrompe === 'chamada' && <p>{t('Você está em uma chamada. Ao instalar, você sai dela.')}</p>}
      </Dialogo>
    )
  }
  const baixando = estado === 'baixando'
  return (
    <Dialogo
      key="baixar"
      titulo={t('Kymera {versao} disponível', { versao })}
      confirmar={baixando ? t('Baixando… {progresso}%', { progresso }) : t('Baixar atualização')}
      cancelar={baixando ? t('Baixar em segundo plano') : t('Depois')}
      ocupado={baixando}
      aoConfirmar={() => window.kymera.baixarAtualizacao()}
      fecharAoConfirmar={false}
      aoFechar={aoFechar}
    >
      {novidades.length > 0 && <ListaNovidades itens={novidades} />}
      {baixando && <progress aria-label={t('Download da atualização')} max={100} value={progresso} />}
    </Dialogo>
  )
}
